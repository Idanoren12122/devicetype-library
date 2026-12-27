-- Estimated spend per person and day, so that one person cannot use up the budget everyone shares.
ALTER TABLE ai_usage ADD COLUMN micros INTEGER NOT NULL DEFAULT 0;
