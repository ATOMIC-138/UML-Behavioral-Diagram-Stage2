const counts = Array.from({ length: 11 }, (_, i) => i + 2);
const words = ['yes','else','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth','eleventh','twelfth'];
const guards = {
  short: words,
  long: ['paymentSuccessfullyCompleted','customerAccountRequiresVerification','insufficientAvailableInventory'],
  chinese: ['付款成功','庫存不足','需要重新確認訂單'],
  mixed: ['Payment付款成功','Order訂單取消','Stock庫存不足'],
  repeated: ['ready','ready','readY'],
};
function expression(n, kind = 'short') {
  const list = guards[kind], g = i => list[i % list.length];
  return '(i1 . C) alt [' + g(0) + ',' + g(1) + '] (i2 . C)' +
    Array.from({ length: n-2 }, (_, i) => '\nalt [' + g(i+2) + '] (i' + (i+3) + ' . C)').join('');
}
module.exports = { counts, guards, expression };
