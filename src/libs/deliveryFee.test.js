import test from "node:test";
import assert from "node:assert/strict";
import {deliveryFeeCents,MAX_ORDER_CENTS} from "./deliveryFee.js";
test("unchecked never charges a fee",()=>assert.equal(deliveryFeeCents(false,"2500",true),0));
test("only administrators can add fees",()=>assert.equal(deliveryFeeCents(true,"2500",false),null));
test("exact cents",()=>assert.equal(deliveryFeeCents(true,"2500.25",true),250025));
test("reject invalid or unbounded charged fee",()=>{for(const value of ["","0","-1","1.001","hello","1e3","100000000"])assert.equal(deliveryFeeCents(true,value,true),null);});
test("money limit equals backend DecimalField",()=>assert.equal(deliveryFeeCents(true,"99999999.99",true),MAX_ORDER_CENTS));
