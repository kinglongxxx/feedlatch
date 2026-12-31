-- The input here is a fixed fixture. Each nonzero amount agrees in sign with
-- the quantity delta. Each SKU appears exactly once at each location.
CREATE TEMP VIEW places AS
WITH lists AS (
  SELECT src, sku, location, 'units_short' AS bucket, -qty AS score
  FROM variance WHERE qty < 0
  UNION ALL
  SELECT src, sku, location, 'units_over', qty
  FROM variance WHERE qty > 0
  UNION ALL
  SELECT src, sku, location, 'value_short', -cents
  FROM variance WHERE qty < 0 AND cents < 0
  UNION ALL
  SELECT src, sku, location, 'value_over', cents
  FROM variance WHERE qty > 0 AND cents > 0
)
SELECT *,
  row_number() OVER (
    PARTITION BY location, bucket ORDER BY score DESC, src
  ) AS place,
  rank() OVER (
    PARTITION BY location, bucket ORDER BY score DESC
  ) AS with_ties
FROM lists;

-- A row that meets two criteria still describes one item in one place.
CREATE TEMP VIEW jobs AS
SELECT location, sku, min(place) AS best_place, count(*) AS slots
FROM places WHERE place <= 20
GROUP BY location, sku;

-- Keep all ties for the comparison run. This may exceed the intended cap.
CREATE TEMP VIEW tied_jobs AS
SELECT location, sku, min(with_ties) AS best_place, count(*) AS slots
FROM places WHERE with_ties <= 20
GROUP BY location, sku;
