interface Preferences {
  character: string; scale: number; topmost: boolean; reduced: boolean; idleChat: boolean;
  custom: boolean; mini: boolean; shiftReminder: boolean; liveChat: boolean; private: boolean;
}

export function liveReason(prefs: Preferences, hasImage: boolean) {
  if (prefs.mini) return 'mini';
  if (prefs.custom && hasImage) return 'custom';
  if (prefs.shiftReminder) return 'shiftReminder';
  if (prefs.idleChat && prefs.liveChat && !prefs.private) return 'liveChat';
  return null;
}

// This allowlist is also the entire native cache. Keep all financial and
// scheduling data, imported images and user-provided strings in the web origin.
export function residentOptions(prefs: Preferences, hasImage: boolean) {
  return {
    girl: prefs.character === 'girl',
    scale: [75, 100, 125, 150].includes(prefs.scale) ? prefs.scale : 100,
    topmost: !!prefs.topmost, reduced: !!prefs.reduced,
    idle: !!prefs.idleChat, live: liveReason(prefs, hasImage) !== null
  };
}
