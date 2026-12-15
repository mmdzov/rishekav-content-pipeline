import test from "node:test";
import assert from "node:assert/strict";
import { mapMetrics, toNumber, freshResponse, classify, ageHours, snapshotTitle } from "../src/snapshot-metrics.mjs";

test("maps carousel metrics and preserves zeros", () => {
  const m = mapMetrics({media_type:"CAROUSEL_ALBUM",media_views:0,carousel_album_reach:0,media_total_like_count:0,media_total_comments_count:0,carousel_album_saved:0,media_shares:0,carousel_album_engagement:0,media_profile_visits:0,media_follows:0});
  assert.equal(Object.values(m).every(v=>v===0),true);
});
test("missing and invalid metrics stay null, never become zero", () => {
  assert.equal(toNumber(undefined),null); assert.equal(toNumber(""),null); assert.equal(toNumber(-1),null); assert.equal(toNumber("no"),null); assert.equal(toNumber("4"),4);
});
test("freshness requires an explicit cache miss or empty cache age", () => {
  assert.equal(freshResponse({},null,[]),true); assert.equal(freshResponse({instagram:600},null,[]),false); assert.equal(freshResponse({}, {cached:true},[]),false); assert.equal(freshResponse(null,null,[]),false);
});
test("snapshot classification gates invalid, cached, partial and valid data", () => {
  assert.equal(classify({matches:1,placeholder:false,fresh:true,metrics:{a:0,b:2}}),"Valid");
  assert.equal(classify({matches:1,placeholder:false,fresh:true,metrics:{a:0,b:null}}),"Partial");
  assert.equal(classify({matches:1,placeholder:false,fresh:false,metrics:{a:0}}),"Cached");
  assert.equal(classify({matches:0,placeholder:false,fresh:true,metrics:{a:0}}),"Unavailable");
});
test("age and deterministic snapshot name", () => {
  assert.equal(ageHours("2026-12-14T20:00:00Z",new Date("2026-12-15T20:00:00Z")),24);
  assert.equal(snapshotTitle("RSK-C-2","24h","2026-12-14"),"RSK-C-2 | 24h | 2026-12-14");
});

test("enforces realistic age windows for 24h, 72h and 7d checkpoints", async () => {
  const { checkpointAgeValid } = await import("../src/snapshot-metrics.mjs");
  assert.equal(checkpointAgeValid("24h", 24), true);
  assert.equal(checkpointAgeValid("24h", 10), false);
  assert.equal(checkpointAgeValid("72h", 70), true);
  assert.equal(checkpointAgeValid("7d", 168), true);
  assert.equal(checkpointAgeValid("7d", null), false);
});

test("maps single-image metrics using media-level fields, not carousel fields", () => {
  const m = mapMetrics({
    media_type: "IMAGE",
    media_views: 12,
    media_reach: 10,
    media_total_like_count: 3,
    media_total_comments_count: 2,
    media_saved: 4,
    media_shares: 1,
    media_engagement: 10,
    media_profile_visits: 1,
    media_follows: 0,
    carousel_album_reach: 999,
    carousel_album_saved: 999,
    carousel_album_engagement: 999
  });
  assert.deepEqual(m, {
    Views: 12, Reach: 10, Likes: 3, Comments: 2, Saves: 4,
    Shares: 1, Engagement: 10, "Profile Visits": 1, Follows: 0
  });
});
