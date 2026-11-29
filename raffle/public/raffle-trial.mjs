import {playSound} from './game-sounds.mjs';

const ticket = document.getElementById('trial-ticket');
const draw = document.getElementById('trial-draw');
const status = document.getElementById('trial-status');
const image = document.getElementById('sample-art');
const serial = number => String(number).padStart(5, '0');
let sample;

function randomSerial() {
  const word = new Uint16Array(1);
  do { crypto.getRandomValues(word); } while (word[0] >= 60000);
  return word[0] % 10000 + 1;
}

ticket.disabled = false;
ticket.onclick = () => {
  sample = randomSerial();
  const isGold = sample <= 100;
  image.src = isGold ? '/house-raffle-ticket-gold.svg' : '/house-raffle-ticket-standard.svg';
  image.alt = isGold ? 'Sample Gold raffle ticket' : 'Sample Standard raffle ticket';
  image.hidden = false;
  document.getElementById('sample-serial').textContent = 'Sample #' + serial(sample) + (isGold ? ' · Gold' : ' · Standard');
  status.textContent = 'Sample ticket ready. Try a draw to see if its number comes up.';
  draw.disabled = false;
  playSound('ticket');
};

draw.onclick = () => {
  const winners = new Set();
  while (winners.size < 5) winners.add(randomSerial());
  const matched = winners.has(sample);
  status.textContent = 'Sample draw: ' + [...winners].map(serial).join(', ') + '. ' +
    (matched ? 'Your sample ticket matched!' : 'Your sample ticket did not match.');
  draw.disabled = true;
  playSound(matched ? 'win' : 'miss');
};
