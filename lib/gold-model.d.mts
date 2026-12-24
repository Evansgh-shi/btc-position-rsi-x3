export type GoldData = {
  version:2; checkedAt:string; windowCheckedOn:string;
  spot:{price:number;asOf:string};
  window:{period:string;equity:number;cape:number;m2:number;gdp:number;levels:number[][]};
};
export const CUTS:number[];
export const WEIGHTS:number[];
export const WINDOW:number;
export function quarterOf(date:Date):number;
export function quarterName(q:number):string;
export function quarterIndex(s:string):number;
export function isGold(x:unknown):x is GoldData;
export function calculateGold(data:GoldData,options?:{price?:number;equity?:number;cape?:number;m2?:number}):{
  price:number;equity:number;cape:number;m2:number;buffett:number;score:number;cuts:number[];tier:number;
  factors:{rank:number;points:number;low:number;median:number;high:number}[];
};
