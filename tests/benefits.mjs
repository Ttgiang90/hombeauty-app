import test from "node:test";
import assert from "node:assert/strict";
import { careStage, calculateCardSummary, expiryFrom } from "../js/services/benefits.js";

test("Gift care milestones and inclusive expiry use business dates", () => {
  const card = { id:"gift", purchaseDate:"2024-12-21", status:"active", purchasedSessions:2,
    bonusSessions:0, openingUsedSessions:0, careDays:2, expiryDate:expiryFrom("2024-12-21",20) };
  const stage = (day, used=0) => careStage({...card,...calculateCardSummary(card,
    used ? [{cardId:card.id,sessionsUsed:used}] : [],day)},day);
  assert.equal(stage("2024-12-20"),null);
  assert.equal(stage("2024-12-22"),"unused");
  assert.equal(stage("2024-12-23"),"care:2");
  assert.equal(stage("2025-01-07",1),"expiry:2025-01-10");
  assert.equal(stage("2025-01-10"),"expiry:2025-01-10");
  assert.equal(stage("2025-01-11"),null);
  assert.equal(stage("2025-01-07",2),null);
  card.status="cancelled";
  assert.equal(stage("2025-01-07"),null);
  assert.equal(expiryFrom("2024-02-28",1),"2024-02-29");
  assert.equal(expiryFrom("2024-02-28",null),null);
});
