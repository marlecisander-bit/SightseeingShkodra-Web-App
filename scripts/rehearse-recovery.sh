#!/usr/bin/env bash
# Offline logical recovery exercise. No external database URLs or data are used.
set -euo pipefail
umask 077
unset PGHOSTADDR PGDATABASE PGUSER PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPASSFILE
work=$(mktemp -d /tmp/shkodra-recovery.XXXXXXXX)
export PGHOST="$work" PGPORT=5432 PGUSER=drill
cleanup() {
  if [[ -f "$work/data/postmaster.pid" ]]; then
    pg_ctl -D "$work/data" -m fast -w stop >/dev/null || return 1
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
initdb -U drill -D "$work/data" --auth-local=trust --auth-host=reject --no-locale -E UTF8 >/dev/null
pg_ctl -D "$work/data" -o "-k $work -c listen_addresses=''" -l "$work/server.log" -w start
createdb sample
psql -X -v ON_ERROR_STOP=1 sample <<'SQL'
CREATE TABLE departures(id int PRIMARY KEY, capacity int CHECK (capacity > 0));
CREATE TABLE bookings(id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 departure int REFERENCES departures, seats int NOT NULL CHECK(seats > 0));
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_only ON bookings FOR SELECT USING (true);
INSERT INTO departures VALUES (1, 10);
INSERT INTO bookings(departure,seats) VALUES (1,2),(1,3);
SQL
pg_dump -Fc -f "$work/sample.dump" sample
createdb recovered
pg_restore --exit-on-error --single-transaction -d recovered "$work/sample.dump"
psql -X -v ON_ERROR_STOP=1 recovered <<'SQL'
DO $$
BEGIN
 IF (SELECT count(*) FROM bookings) <> 2 OR
    (SELECT sum(seats) FROM bookings JOIN departures ON departure=departures.id) IS DISTINCT FROM 5 OR
    NOT (SELECT relrowsecurity FROM pg_class WHERE oid='bookings'::regclass) OR
    NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='bookings' AND policyname='read_only')
 THEN RAISE EXCEPTION 'Restored data or policy mismatch'; END IF;
 IF nextval(pg_get_serial_sequence('bookings','id')) <> 3 THEN RAISE EXCEPTION 'Identity sequence mismatch'; END IF;
 BEGIN
   INSERT INTO bookings(departure,seats) VALUES (99,1);
   RAISE EXCEPTION 'Missing foreign key';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
END $$;
SQL
echo 'Synthetic recovery passed for rows, foreign key, identity sequence and RLS policy.'
