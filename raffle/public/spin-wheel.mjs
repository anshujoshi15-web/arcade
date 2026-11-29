import {playSound} from './game-sounds.mjs';

export const tiers = [
  {name:'White', color:'#f3f7ff', points:0},
  {name:'Pink-red', color:'#ff527d', points:1},
  {name:'Yellow-gold', color:'#ffe269', points:2},
  {name:'Cyan-blue', color:'#58eaff', points:3},
  {name:'Green', color:'#6aff9c', points:4},
  {name:'Purple', color:'#c798ff', points:5}
];
export const tierFor = pocket => pocket % 2 === 0 ? tiers[0] : tiers[((pocket - 1) % 10) / 2 + 1];
const sweep = 3.6;
const spinDuration = 3000;
// Start and finish at rest, with the fastest motion near the middle.
const easeMotion = progress => progress ** 3 * (10 + progress * (-15 + 6 * progress));
const wrap = angle => ((angle % 360) + 360) % 360;
const polar = (radius, angle) => {
  const radians = angle * Math.PI / 180;
  return [250 + radius * Math.sin(radians), 250 - radius * Math.cos(radians)];
};
function svg(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  return node;
}
function drawPocket() {
  const random = new Uint8Array(1);
  do { crypto.getRandomValues(random); } while (random[0] >= 200);
  return random[0] % 100 + 1;
}
function makePocket(number) {
  const angle = (number - 1) * sweep;
  const start = angle - sweep / 2;
  const end = angle + sweep / 2;
  const point = (radius, at) => polar(radius, at).join(' ');
  const sector = 'M ' + point(230,start) + ' A 230 230 0 0 1 ' + point(230,end) +
    ' L ' + point(181,end) + ' A 181 181 0 0 0 ' + point(181,start) + ' Z';
  const [x,y] = polar(204,angle);
  const group = svg('g', {class:'roulette-pocket','data-pocket':number});
  group.style.setProperty('--pocket-color', tierFor(number).color);
  group.append(svg('path',{d:sector}));
  const label = svg('text',{x,y,transform:'rotate(' + angle + ' ' + x + ' ' + y + ')'});
  label.textContent = number;
  group.append(label);
  return group;
}

function setup() {
  const el = id => document.getElementById(id);
  const stage = el('roulette-stage');
  const wheel = el('spin-disc');
  const ball = el('roulette-ball');
  const center = el('spin-stop');
  const button = el('spin');
  const pockets = Array.from({length:100}, (_,i) => makePocket(i+1));
  wheel.append(...pockets);
  let wheelAngle = 0;
  let ballAngle = 0;
  let spins = 0;
  let points = 0;
  let winner;
  const paint = (wheelAt, ballAt, radius) => {
    wheel.setAttribute('transform','rotate(' + wheelAt + ' 250 250)');
    const [x,y] = polar(radius,ballAt);
    ball.setAttribute('cx',x);
    ball.setAttribute('cy',y);
    const underBall = Math.round(wrap(ballAt-wheelAt)/sweep) % 100 + 1;
    stage.style.setProperty('--roulette-glow', tierFor(underBall).color);
  };
  paint(wheelAngle, ballAngle, 247);
  button.disabled = false;
  button.onclick = () => {
    button.disabled = true;
    winner?.classList.remove('landed');
    const pocket = drawPocket();
    const tier = tierFor(pocket);
    const endWheel = wheelAngle + 540;
    const relative = (pocket - 1) * sweep;
    const endBall = ballAngle - 720 - wrap(ballAngle - endWheel - relative);
    center.textContent = '—';
    center.style.removeProperty('color');
    el('spin-color').textContent = 'Ball in motion';
    el('spin-result').textContent = 'Spinning…';
    stage.classList.add('spinning');
    const finish = () => {
      wheelAngle = wrap(endWheel);
      ballAngle = wrap(endBall);
      paint(wheelAngle,ballAngle,205);
      stage.classList.remove('spinning');
      winner = pockets[pocket - 1];
      winner.classList.add('landed');
      center.textContent = pocket;
      center.style.color = tier.color;
      el('spin-color').textContent = tier.name;
      el('spin-count').textContent = ++spins;
      el('token-count').textContent = points += tier.points;
      el('spin-result').textContent = 'Pocket ' + pocket + ' · ' + tier.name +
        (tier.points ? ' · +' + tier.points + ' practice points.' : ' · No win.');
      playSound(tier.points ? 'win' : 'miss');
      button.disabled = false;
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    playSound('spin');
    const start = performance.now();
    function frame(now) {
      const t = Math.min(1, (now - start) / spinDuration);
      const motion = easeMotion(t);
      const drop = easeMotion(Math.max(0, (t - .76) / .24));
      paint(wheelAngle+(endWheel-wheelAngle)*motion,ballAngle+(endBall-ballAngle)*motion,247-42*drop);
      if (t < 1) requestAnimationFrame(frame);
      else finish();
    }
    requestAnimationFrame(frame);
  };
}
if (typeof document !== 'undefined') setup();
