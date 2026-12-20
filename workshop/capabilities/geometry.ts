// A computed difference (e.g. 2.56 - 2.50) or vector norm can round an
// inclusive endpoint outwards. Cap the correction in double precision,
// and scale it down for tiny limits. A zero tolerance stays exact.
export function atMost(value:number,limit:number){
  return value<=limit || value-limit<=Number.EPSILON*Math.min(8,128*Math.abs(limit))
}
