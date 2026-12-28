import test from "node:test";
import assert from "node:assert/strict";
import { careTask, careStage, calculateCardSummary, expiryFrom } from "../js/services/benefits.js";

test("Gift care milestones and inclusive expiry use business dates", () => {
  const card = { id:"gift", purchaseDate:"2024-12-21", status:"active", purchasedSessions:2,
    bonusSessions:0, openingUsedSessions:0, careDays:2, expiryDate:expiryFrom("2024-12-21",20) };
  const stage = (day, used=0) => careStage({...card,...calculateCardSummary(card,
    used ? [{cardId:card.id,sessionsUsed:used}] : [],day)},day);
  assert.equal(stage("2024-12-20"),null);
  assert.equal(stage("2024-12-22"),"unused");
  assert.equal(stage("2024-12-23"),"care:2");
  assert.equal(stage("2025-01-07",1),"expiry:2025-01-10");
  assert.equal(stage("2025-01-10"),"today:2025-01-10");
  assert.equal(stage("2025-01-11"),"expired:2025-01-10");
  assert.equal(stage("2025-01-07",2),null);
  card.status="cancelled";
  assert.equal(stage("2025-01-07"),null);
  assert.equal(expiryFrom("2024-02-28",1),"2024-02-29");
  assert.equal(expiryFrom("2024-02-28",null),null);
});

test("Ozone across New Year: only unhandled due stages count, postponement and extension are scoped",()=>{
  const gift={id:"a",customerId:"b",purchaseDate:"2026-12-23",expiryDate:"2027-01-12",
    careDays:10,warnDays:3,effectiveStatus:"active",remainingSessions:1};
  const marks=[];
  const task=day=>careTask(gift,marks,day);
  assert.equal(task("2027-01-01").pending,false);
  assert.equal(task("2027-01-02").stage,"care:10");
  marks.push({id:"a",customerId:"b",stage:"care:10",until:"2027-01-03"});
  assert.equal(task("2027-01-02").pending,false);
  assert.equal(task("2027-01-03").pending,true);
  delete marks[0].until;
  assert.equal(task("2027-01-08").pending,false);
  assert.equal(task("2027-01-09").stage,"expiry:2027-01-12");
  marks.push({id:"a",customerId:"b",stage:"expiry:2027-01-12"});
  assert.equal(task("2027-01-11").pending,false);
  assert.equal(task("2027-01-12").pending,true);
  assert.equal(task("2027-01-13").stage,"expired:2027-01-12");
  gift.expiryDate="2027-01-19";
  assert.equal(task("2027-01-13").pending,false);
  assert.equal(task("2027-01-16").pending,true);
  gift.remainingSessions=0;
  assert.equal(task("2027-01-20").pending,false);
});
