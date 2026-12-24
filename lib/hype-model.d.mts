export type Stats = { current:number; rank:number; low:number; median:number; high:number };
export type Hype = {
  version:1; start:string; date:string; price:number; cap:number; checkedAt:string;
  incomes:number[]; factors:Stats[]; composite:Stats; trend:number[];
  oi:{ date:string; value:number; total:number } | null;
  usdc:{ date:string; value:number; week:number; month:number } | null;
  rates:{ offset:number; month:string; date:string; rate:number }[] | null;
};
export const DAY:number;
export const WINDOW:number;
export const HALF_LIFE:number;
export function iso(ms:number):string;
export function isHype(value:unknown):value is Hype;
export function regime(rank:number):"cheap" | "fair" | "rich";
