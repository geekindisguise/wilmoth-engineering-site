// Rosie's system drawing on /projects/: the step texts and the inline SVG.
// js/diagram.js runs the step buttons.
// Rosie's system, simplified. Every part name comes from copy already on
// the site, plus the HV fuse and service disconnect. Coordinates are SVG units;
// the drawing is 400 wide so its labels stay readable on a phone.
//   data-on     steps in which a wire is live or a contact is closed
//   data-focus  steps that outline a part
export const STEPS = [
  ['off', 'Key off', 'Both contactors are open, so everything below them is dead. The pack side is always live, which is why it has its own fuse and a service disconnect.'],
  ['wake', '12 V on', 'The 12 V battery wakes the BMS and the controllers. No high voltage has moved yet.'],
  ['bms', 'BMS check', 'The battery management system reads the pack: voltage, temperatures and state of charge. The contactors stay open until it&rsquo;s satisfied.'],
  ['pre', 'Precharge', 'The negative contactor closes first. Then the precharge resistor lets the DC link, the capacitors inside the motor controller, fill slowly. Closing straight into empty capacitors can weld the contacts.'],
  ['main', 'Contactors closed', 'With the DC link near pack voltage, the positive contactor closes and precharge drops out. The DC-DC converter starts keeping the 12 V battery charged.'],
  ['drive', 'Drive', 'The motor controller draws from the pack and drives the motor.'],
  ['charge', 'Plug in', 'At a J1772 station the pilot signal tells the car how much current it may draw. The charger fills the pack through the same contactors. This is the part I&rsquo;m building a controller for.'],
  ['service', 'Service', 'Pulling the service disconnect opens the high-voltage path ahead of the fuse, whatever the contactors are doing. It comes out before anyone works on the high-voltage side.'],
];

export function diagram() {
  const LIVE = 'pre main drive charge';          // past the contactors
  const FED = 'off wake bms pre main drive charge'; // past the service disconnect
  const LV = 'wake bms pre main drive charge';
  const wire = (d, on, cls = 'hv') => `<path class="w ${cls}" d="${d}"${on ? ` data-on="${on}"` : ' data-always'}/>`;
  const sw = (x, y1, y2, on, cls = '') => `<g class="sw ${cls}"><path class="w hv blade" d="M${x} ${y2}V${y1}" style="transform-origin:${x}px ${y2}px" data-on="${on}"/><circle cx="${x}" cy="${y1}" r="3"/><circle cx="${x}" cy="${y2}" r="3"/></g>`;
  const box = (x, y, w, h, focus = '') => `<rect class="part" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"${focus ? ` data-focus="${focus}"` : ''}/>`;
  const text = (x, y, s, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}">${s}</text>`;
  const dot = (x, y, on) => `<circle class="dot" cx="${x}" cy="${y}" r="3.2" data-on="${on}"/>`;
  return `<svg class="sys" viewBox="0 0 400 420" role="img" aria-labelledby="sys-t">
        <title id="sys-t">Rosie&rsquo;s high-voltage system: the battery pack feeds a service disconnect, HV fuse and two contactors with a precharge path, then the charger, motor controller and DC-DC converter. The steps beside the drawing describe each state.</title>
        ${wire('M120 60V82')}
        ${sw(120, 82, 106, FED, 'right')}
        ${wire('M120 106V172', FED)}
        ${wire('M120 156H172V164', FED)}
        ${wire('M172 184V216H120', LIVE)}
        ${wire('M120 200V238H44V272', LIVE)}
        ${wire('M120 238H322V272', LIVE)}
        ${wire('M176 238V272', LIVE)}
        ${wire('M270 60V172')}
        ${wire('M270 200V252H76V272', LIVE)}
        ${wire('M270 252H354V272', LIVE)}
        ${wire('M224 252V272', LIVE)}
        ${sw(120, 172, 200, 'main drive charge', 'right')}
        ${sw(270, 172, 200, LIVE)}
        ${sw(172, 164, 184, 'pre', 'small')}
        ${wire('M200 334V364', 'drive')}
        ${wire('M60 372V334', 'charge', 'lv')}
        ${wire('M338 334V372', 'main drive charge', 'lv')}
        ${wire('M382 388H393V38H384', LV, 'lv')}
        ${wire('M306 38H294', 'bms pre main drive charge', 'lv')}
        ${dot(120, 156, FED)}${dot(120, 216, LIVE)}${dot(120, 238, LIVE)}${dot(176, 238, LIVE)}${dot(224, 252, LIVE)}${dot(270, 252, LIVE)}
        ${box(96, 16, 198, 44, 'off bms service')}${text(195, 43, 'Battery pack')}
        ${text(110, 72, '+')}${text(282, 73, '&minus;')}
        ${box(306, 18, 78, 40, 'wake bms')}${text(345, 43, 'BMS')}
        ${text(108, 90, 'Service', 'end')}${text(108, 104, 'disconnect', 'end')}
        ${box(113, 118, 14, 28, 'off service')}<path class="w hv" d="M120 118V146" data-on="${FED}"/>${text(106, 136, 'HV fuse', 'end')}
        ${text(108, 190, 'Contactor +', 'end')}
        ${text(282, 190, 'Contactor &minus;', 'start')}
        ${box(166, 190, 12, 20, 'pre')}${text(185, 192, 'Precharge', 'start')}
        ${box(14, 272, 92, 62, 'charge')}${text(60, 307, 'Charger')}
        ${box(128, 272, 144, 62, 'pre main drive')}<path class="cap" d="M196 279V297M204 279V297"/>${text(200, 311, 'DC link', 'middle').replace('<text', '<text class="sub"')}${text(200, 327, 'Motor controller')}
        <path class="w hv" d="M176 272V288H196M224 272V288H204" data-on="${LIVE}"/>
        ${box(294, 272, 88, 62, 'main')}${text(338, 307, 'DC-DC')}
        ${box(14, 372, 92, 34, 'charge')}${text(60, 393, 'J1772 inlet')}
        <rect class="part" x="152" y="364" width="96" height="42" rx="21" data-focus="drive"/>${text(200, 389, 'Motor')}
        ${box(294, 372, 88, 34, 'wake main')}${text(338, 393, '12 V battery')}
      </svg>`;
}
