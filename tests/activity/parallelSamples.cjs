// Accepted PA samples shared by the unit and real Chrome suites.
module.exports = [
  { name:'two', source:'((i1 . C) par (i2 . C)) >> (i3 . ◉)' },
  { name:'three', source:'((i1 . i4 . C) par (i2 . C) par (i3 . C)) >> (i5 . ◉)' },
  { name:'local', source:'((i1 . C) par (i2 . 0) par (i3 . C)) >> ([activityFinal]: i4 . 0)' },
  { name:'repeated', source:'((i1 . C) par (i1 . C)) >> (i2 . ◉)' },
  { name:'guards', source:'((i1 . C) alt (i2 . C)) >> ((i3 . C) par (i4 . C)) >> (i5 . ◉)',
    context:{ interactions:{i1:{guard:'ready'},i2:{guard:'else'}} } },
  { name:'invalid', source:'((i1 . C) par (i2 . C)) >> fork(i3 . C, i4 . C) >> join[ready] >> (i5 . ◉)' },
];
