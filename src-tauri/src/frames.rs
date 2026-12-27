use serde::Deserialize;
use std::{collections::HashMap, io::Cursor, sync::LazyLock};
use tauri::AppHandle;

#[derive(Deserialize)]
struct Motion {
    badge: String,
    // pose, duration (ms), x and y offsets on a 152 × 218 logical surface
    frames: Vec<(String, u64, i32, i32)>,
}

#[derive(Deserialize)]
struct Badge {
    color: String,
    rows: Vec<String>,
}

static MOVES: LazyLock<Vec<Motion>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/pet/motions.json")).expect("bundled motions")
});
static BADGES: LazyLock<HashMap<String, Badge>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/pet/badges.json")).expect("bundled badges")
});

pub fn count() -> usize {
    MOVES.len()
}

pub fn duration(motion: usize, frame: usize) -> Option<u64> {
    MOVES.get(motion)?.frames.get(frame).map(|f| f.1)
}

fn pose_name(girl: bool, pose: &str) -> String {
    let variant = if girl { "girl" } else { "boy" };
    let pose = match pose {
        "peek" if girl => "look",
        "peek" => "phone",
        "point" if girl => "think",
        other => other,
    };
    format!("{variant}-{pose}")
}

fn decode(bytes: &[u8]) -> Option<(Vec<u8>, usize, usize)> {
    // Only the app's own embedded RGBA frames reach this decoder. Imported
    // characters stay in the WebView and retain the existing size limits.
    let mut reader = png::Decoder::new(Cursor::new(bytes)).read_info().ok()?;
    let len = reader.output_buffer_size()?;
    if len > 8 * 1024 * 1024 {
        return None;
    }
    let mut raw = vec![0; len];
    let meta = reader.next_frame(&mut raw).ok()?;
    if meta.color_type != png::ColorType::Rgba || meta.bit_depth != png::BitDepth::Eight {
        return None;
    }
    Some((raw, meta.width as usize, meta.height as usize))
}

fn pixel(p: &[u8]) -> u32 {
    let a = u32::from(p[3]);
    let channel = |v: u8| (u32::from(v) * a + 127) / 255;
    (a << 24) | (channel(p[0]) << 16) | (channel(p[1]) << 8) | channel(p[2])
}

// Downsample after alpha premultiplication so invisible edge colors cannot
// create dark outlines. Upscaled pixels retain their original sharp edges.
fn sample(
    raw: &[u8],
    (sw, sh): (usize, usize),
    (tw, th): (usize, usize),
    (x, y): (usize, usize),
) -> u32 {
    let read = |sx, sy| {
        let i: usize = (sy * sw + sx) * 4;
        pixel(&raw[i..i + 4])
    };
    if tw >= sw && th >= sh {
        return read((2 * x + 1) * sw / (2 * tw), (2 * y + 1) * sh / (2 * th));
    }
    let mut total = [2u32; 4];
    for b in [1, 3] {
        let sy = (4 * y + b) * sh / (4 * th);
        for a in [1, 3] {
            let sx = (4 * x + a) * sw / (4 * tw);
            let channels = read(sx, sy).to_le_bytes();
            for (dst, v) in total.iter_mut().zip(channels) {
                *dst += u32::from(v);
            }
        }
    }
    u32::from_le_bytes(total.map(|s| (s / 4) as u8))
}

// A bounded cache of the scaled frames for just this character and DPI.
// No texture atlas, no per-frame decompression after the first reaction.
#[derive(Default)]
pub struct Painter {
    key: (bool, usize, usize),
    decoded: HashMap<String, Vec<u32>>,
}

impl Painter {
    pub fn clear(&mut self) {
        self.decoded = HashMap::new();
    }

    pub fn draw(
        &mut self,
        app: &AppHandle,
        girl: bool,
        size: (usize, usize),
        animation: Option<(usize, usize)>,
    ) -> Option<Vec<u32>> {
        let (w, h) = size;
        if w == 0 || h == 0 || w > 1536 || h > 2048 {
            return None;
        }
        if self.key != (girl, w, h) {
            self.key = (girl, w, h);
            self.clear();
        }
        let step = animation.and_then(|(m, f)| {
            let motion = MOVES.get(m)?;
            Some((motion.frames.get(f)?, &motion.badge, f))
        });
        let (pose, dx, dy) = match step {
            Some(((name, _, x, y), _, _)) => (name.as_str(), *x, *y),
            None => ("idle", 0, 0),
        };
        let name = pose_name(girl, pose);
        // An extreme display scale must not multiply the whole ten-pose cache.
        if !self.decoded.contains_key(&name)
            && (self.decoded.len() + 1) * w * h * 4 > 6 * 1024 * 1024
        {
            self.decoded
                .retain(|k, _| k.ends_with("-idle") && 2 * w * h * 4 <= 6 * 1024 * 1024);
        }
        let sprite = match self.decoded.entry(name.clone()) {
            std::collections::hash_map::Entry::Occupied(o) => o.into_mut(),
            std::collections::hash_map::Entry::Vacant(v) => {
                let resolver = app.asset_resolver();
                let prefix = format!("assets/{name}-");
                let path = resolver.iter().map(|(k, _)| k).find(|p| {
                    p.trim_start_matches('/').starts_with(&prefix) && p.ends_with(".png")
                })?;
                let asset = resolver.get(path.into_owned())?;
                let (raw, sw, sh) = decode(asset.bytes())?;
                let scale = (w as f64 / sw as f64).min(h as f64 * 0.83 / sh as f64);
                let tw = ((sw as f64 * scale).round() as usize).min(w);
                let th = ((sh as f64 * scale).round() as usize).min(h);
                let mut surface = vec![0u32; w * h];
                for y in 0..th {
                    for x in 0..tw {
                        surface[(h - th + y) * w + (w - tw) / 2 + x] =
                            sample(&raw, (sw, sh), (tw, th), (x, y));
                    }
                }
                v.insert(surface)
            }
        };
        let shift_x = (dx as f64 * w as f64 / 152.).round() as isize;
        let shift_y = (dy as f64 * h as f64 / 218.).round() as isize;
        let mut scene = vec![0u32; w * h];
        let left = shift_x.max(0) as usize;
        let src = (-shift_x).max(0) as usize;
        let n = w - left - src;
        for y in 0..h {
            let target = y as isize + shift_y;
            if (0..h as isize).contains(&target) {
                let off = target as usize * w + left;
                scene[off..off + n].copy_from_slice(&sprite[y * w + src..y * w + src + n]);
            }
        }
        if let Some((_, key, idx)) = step {
            let badge = BADGES.get(key)?;
            let color =
                0xff000000 | u32::from_str_radix(badge.color.trim_start_matches('#'), 16).ok()?;
            let unit = (w / 49).max(1);
            let x0 = w * 68 / 100;
            let y0 = h * (13 - (idx % 3) * 2) / 100;
            for (j, row) in badge.rows.iter().enumerate() {
                for (i, bit) in row.bytes().enumerate() {
                    if bit != b'1' {
                        continue;
                    }
                    for py in y0 + j * unit..(y0 + (j + 1) * unit).min(h) {
                        for px in x0 + i * unit..(x0 + (i + 1) * unit).min(w) {
                            scene[py * w + px] = color;
                        }
                    }
                }
            }
        }
        Some(scene)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bgra_is_premultiplied() {
        assert_eq!(pixel(&[255, 127, 0, 128]), 0x80804000);
        assert_eq!(pixel(&[255, 255, 255, 0]), 0);
    }
    #[test]
    fn downsample_ignores_the_color_of_invisible_pixels() {
        let raw = [255, 0, 0, 255, 0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 255, 0];
        assert_eq!(sample(&raw, (2, 2), (1, 1), (0, 0)), 0x80800000);
        assert_eq!(sample(&raw, (2, 2), (2, 2), (0, 0)), 0xffff0000);
    }
    #[test]
    fn every_motion_rests_and_has_a_badge() {
        assert_eq!(count(), 10);
        for (i, m) in MOVES.iter().enumerate() {
            assert!(duration(i, 0).is_some());
            assert_eq!(duration(i, m.frames.len()), None);
            assert!(BADGES.contains_key(&m.badge));
        }
        assert_eq!(pose_name(true, "peek"), "girl-look");
        assert_eq!(pose_name(false, "point"), "boy-point");
    }
}
