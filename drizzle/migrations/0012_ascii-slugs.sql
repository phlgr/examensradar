-- Store each office's slug in the ASCII form its URLs already use
-- (`köln` → `koeln`), so the database and the URLs name an office the same
-- way. Public URLs do not change: they were transliterated on the way out.
--
-- A slug that is still not plain `a-z0-9-` after transliteration becomes NULL,
-- which the NOT NULL constraint rejects: the migration fails loudly instead of
-- leaving an office unreachable. Fix such a slug by hand, then rerun.
UPDATE `jpa`
SET `slug` = (
	SELECT CASE WHEN t GLOB '*[^a-z0-9-]*' OR t = '' THEN NULL ELSE t END
	FROM (
		SELECT replace(lower(
			replace(replace(replace(replace(replace(replace(replace(
				trim(`jpa`.`slug`),
				'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
				'Ä', 'ae'), 'Ö', 'oe'), 'Ü', 'ue')
		), ' ', '-') AS t
	)
);
