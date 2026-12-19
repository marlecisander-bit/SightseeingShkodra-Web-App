// Retire only the exact stock text. The current offer owns the stop duration.
const legacy = 'Enjoy the sights from the comfort of our van, with optional 10-minute stops at Lake Shkodra, the Cathedral and Mesi Bridge to explore and take photos.';
export function publicInclusions(value:string) {
  return value.trim() === legacy
    ? 'Optional photo stops at Lake Shkodra, the Cathedral and Mesi Bridge.'
    : value;
}
