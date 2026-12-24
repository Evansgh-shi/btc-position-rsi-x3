export type GoldData = {
  version:1; checkedAt:string;
  spot:{price:number; asOf:string};
  real:{date:string; value:number};
  markets:{year:number;equity:number;bonds:number};
  money:{month:string;value:number};
  stock:{period:string;bars:number;etf:number;otc:number};
  flow:{period:string;net:number;mine:number};
};
export const CUTS:number[];
export const WEIGHTS:number[];
export const OUNCES:number;
export function isGold(x:unknown):x is GoldData;
export function calculateGold(data:GoldData, options?:{price?:number;equity?:number;bonds?:number;tonnes?:number}):{
  price:number;equity:number;bonds:number;assets:number;value:number;tonnes:number;
  factors:{ratio:number;rank:number;points:number}[];score:number;cuts:number[];tier:number;
};
