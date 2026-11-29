import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {posix} from 'node:path';
import {Contract, Interface, JsonRpcProvider, ZeroAddress, formatEther, formatUnits, getAddress} from 'ethers';
import solc from 'solc';

const metadataBase = 'https://arcade.thehouseofjoshi.com/puzzle-nft/';
const version = '@openzeppelin/contracts@5.1.0/';
const sourceName = 'contracts/PuzzlePrint.sol';
const artifact = JSON.parse(readFileSync(new URL('./PuzzlePrint.json', import.meta.url)));
const chain = {
  sepolia: {
    id:84532, rpc:'https://sepolia.base.org',
    currency:'0x036CbD53842c5426634e7929541eC2318f3dCF7e',
    coordinator:'0x5C210eF41CD1a72de73bF76eC39637bB0d3d7BEE',
    key:'0x9e1344a1247c8a1785d0a4681a27152bffdb43666ae5bf7d14d24a5efd44bf71'
  },
  base: {
    id:8453, rpc:'https://mainnet.base.org',
    currency:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    coordinator:'0xd5D517aBE5cF79B7e95eC98dB0f0277788aFF634',
    key:'0xdc2f87677b01473c763cb0aee938ed3341512f6057324a584e5944e786144d70'
  }
};
const subscriptionAbi = ['function getSubscription(uint256) view returns (uint96 balance, uint96 nativeBalance, uint64 reqCount, address subOwner, address[] consumers)'];

function exportCompilerInput(outputFile) {
  const sources = {};
  function include(name) {
    if (sources[name]) return;
    const file = name.startsWith(version) ? 'node_modules/@openzeppelin/contracts/' + name.slice(version.length) : name;
    const content = readFileSync(new URL('./' + file, import.meta.url),'utf8');
    sources[name] = {content};
    for (const [, imported] of content.matchAll(/import\s+(?:[^'";]*?from\s+)?['"]([^'"]+)['"]/g)) {
      include(imported.startsWith('.') ? posix.join(posix.dirname(name), imported) : imported);
    }
  }
  include(sourceName);
  const input = {language:'Solidity',sources,settings:{optimizer:{enabled:true,runs:200},evmVersion:'cancun',
    outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
  const result = JSON.parse(solc.compile(JSON.stringify(input)));
  for (const issue of result.errors || []) if (issue.severity === 'error') throw new Error(issue.formattedMessage);
  const compiled = result.contracts[sourceName].PuzzlePrint;
  assert.equal(compiled.evm.bytecode.object, artifact.evm.bytecode.object, 'Compiler input must reproduce the release bytecode.');
  assert.deepEqual(compiled.abi, artifact.abi);
  writeFileSync(outputFile, JSON.stringify(input,null,2) + '\n', {flag:'wx'});
  console.log('Exported verified Standard JSON (' + solc.version() + ') to ' + outputFile);
}

const json = value => console.log(JSON.stringify(value, null, 2));
const nonzero = value => {
  const address = getAddress(value);
  if (address === ZeroAddress) throw new Error('Enter a nonzero wallet address.');
  return address;
};
function utc(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)) throw new Error('Use UTC timestamps in YYYY-MM-DDTHH:MM:SSZ format.');
  const time = new Date(value).getTime();
  if (!Number.isFinite(time) || new Date(time).toISOString().replace('.000Z','Z') !== value) throw new Error('Enter valid UTC timestamps.');
  return time / 1000;
}

function prepare(network, file) {
  const config = JSON.parse(readFileSync(file,'utf8'));
  const opens = utc(config.opens);
  const closes = utc(config.closes);
  if (opens <= Date.now() / 1000 || closes <= opens) throw new Error('Opening must be in the future and before closing.');
  if (typeof config.subscription !== 'string' || !/^[1-9]\d*$/.test(config.subscription)) throw new Error('Provide the subscription ID as a decimal string.');
  if (!Array.isArray(config.nominees) || !config.nominees.length || config.nominees.length > 32) throw new Error('Provide 1–32 nominee wallets.');
  const nominees = config.nominees.map(nonzero);
  if (new Set(nominees).size !== nominees.length) throw new Error('Nominee wallets must be distinct.');
  const setup = [network.currency, network.coordinator, network.key, config.subscription, nonzero(config.house), opens, closes];
  const constructorArguments = [setup, nominees, metadataBase];
  const encoded = new Interface(artifact.abi).encodeDeploy(constructorArguments);
  json({chainId:network.id, setup, nominees, baseURI:metadataBase, constructorArguments, abiEncodedConstructor:encoded});
}

async function metadata() {
  for (const id of [1, 25, 26]) {
    const response = await fetch(metadataBase + id + '.json', {signal:AbortSignal.timeout(10000)});
    assert.ok(response.ok, 'Metadata returned HTTP ' + response.status + ' for token ' + id);
    const nft = await response.json();
    const image = new URL(nft.image);
    assert.equal(image.origin, new URL(metadataBase).origin);
    const artwork = await fetch(image, {signal:AbortSignal.timeout(10000)});
    assert.ok(artwork.ok && artwork.headers.get('content-type')?.startsWith('image/'), 'Artwork unavailable for token ' + id);
    await artwork.body?.cancel();
  }
}

async function inspect(network, value, subscriptionId = '') {
  const provider = new JsonRpcProvider(process.env.PUZZLE_RPC || network.rpc, undefined, {batchMaxCount:5});
  try {
    assert.equal((await provider.getNetwork()).chainId, BigInt(network.id), 'RPC is on the wrong chain.');
    const address = nonzero(value);
    const coordinator = new Contract(network.coordinator, subscriptionAbi, provider);
    if (subscriptionId) {
      const id = BigInt(subscriptionId);
      const [gas, subscription] = await Promise.all([provider.getBalance(address),coordinator.getSubscription(id)]);
      json({chainId:network.id, wallet:address, gasETH:formatEther(gas),
        subscriptionOwner:subscription.subOwner, link:formatUnits(subscription.balance,18)});
      return;
    }
    assert.notEqual(await provider.getCode(address),'0x','No contract deployed at that address.');
    const contract = new Contract(address, artifact.abi, provider);
    const [setup, uri, cap, gate, remaining, count] = await Promise.all([
      contract.setup(), contract.uri(26), contract.SUPPLY(), contract.GATE(), contract.remaining(), contract.recipientCount()
    ]);
    assert.equal(setup.coordinator.toLowerCase(),network.coordinator.toLowerCase());
    assert.equal(setup.usdc.toLowerCase(),network.currency.toLowerCase());
    assert.equal(setup.keyHash.toLowerCase(),network.key.toLowerCase());
    assert.equal(uri,metadataBase + '26.json');
    assert.equal(cap,25000n);
    assert.equal(gate,18182n);
    const [subscription, nominees] = await Promise.all([
      coordinator.getSubscription(setup.subscription),
      Promise.all(Array.from({length:Number(count)}, (_, index) => contract.recipients(index))),
      metadata()
    ]);
    const registered = subscription.consumers.some(consumer => consumer.toLowerCase() === address.toLowerCase());
    json({chainId:network.id, contract:address, house:setup.house, nominees, subscriptionId:String(setup.subscription),
      registered, link:formatUnits(subscription.balance,18), remaining:String(remaining),
      opens:new Date(Number(setup.opens)*1000).toISOString(), closes:new Date(Number(setup.closes)*1000).toISOString()});
    if (!registered || subscription.balance === 0n) process.exitCode = 1;
  } finally { provider.destroy(); }
}
const [command, name, value, subscription] = process.argv.slice(2);
if (command === 'export' && name) exportCompilerInput(name);
else if (command === 'metadata') { await metadata(); console.log('Live metadata and artwork verified for tokens 1, 25 and 26.'); }
else if (command === 'prepare' && chain[name] && value) prepare(chain[name],value);
else if (command === 'inspect' && chain[name] && value) await inspect(chain[name],value,subscription);
else throw new Error('Use export FILE, metadata, prepare sepolia|base CONFIG, or inspect sepolia|base CONTRACT (or WALLET SUBSCRIPTION_ID).');
