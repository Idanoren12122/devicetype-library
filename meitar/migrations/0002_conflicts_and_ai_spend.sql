-- What a sync needs to tell a real conflict from a retry. Both describe the current version of the record.
ALTER TABLE records ADD COLUMN base TEXT;      -- HLC the edit started from; '' = new on that device, NULL = the client did not say
ALTER TABLE records ADD COLUMN replaced TEXT;  -- {hlc, deleted, data} this version overwrote unseen; cleared by the next informed edit

-- Photo readings have their own daily quota.
ALTER TABLE ai_usage ADD COLUMN scans INTEGER NOT NULL DEFAULT 0;

-- Estimated spend of the whole server per UTC month, in millionths of a dollar. No user reference.
CREATE TABLE ai_spend (
  month  TEXT PRIMARY KEY,                     -- YYYY-MM
  micros INTEGER NOT NULL
) WITHOUT ROWID;

-- Lets the daily sweep find leftover `replaced` copies without reading every record.
CREATE INDEX records_replaced ON records (hlc) WHERE replaced IS NOT NULL;
