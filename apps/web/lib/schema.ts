/** The database, step by step. Never change an old step: add a new one, so existing databases can follow. */
export const STEPS = [
  `
  CREATE TABLE players (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL,
    -- the name in small letters, so "Aida" and "AIDA" are the same player
    name_key   text NOT NULL UNIQUE,
    password   text NOT NULL,
    points     integer NOT NULL CHECK (points >= 0),
    wins       integer NOT NULL DEFAULT 0,
    matches    integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX players_by_points ON players (points DESC, wins DESC, id) WHERE matches > 0;

  CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    player_id  uuid NOT NULL REFERENCES players ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX sessions_of_player ON sessions (player_id);

  CREATE TABLE matches (
    id       uuid PRIMARY KEY,
    people   smallint NOT NULL,
    ended_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE match_players (
    match_id   uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
    player_id  uuid NOT NULL REFERENCES players ON DELETE CASCADE,
    fighter    text NOT NULL,
    place      smallint NOT NULL CHECK (place BETWEEN 1 AND 5),
    knockouts  smallint NOT NULL,
    falls      smallint NOT NULL,
    change     integer NOT NULL,
    PRIMARY KEY (match_id, player_id)
  );
  CREATE INDEX matches_of_player ON match_players (player_id);

  -- counts logins and new accounts, against guessing passwords. Old rows are deleted.
  CREATE TABLE attempts (
    key text NOT NULL,
    at  timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX attempts_by_key ON attempts (key, at);
  `,
  `
  -- the private key of this website, made by itself
  CREATE TABLE own_key (
    only_one boolean PRIMARY KEY DEFAULT true CHECK (only_one),
    secret   text NOT NULL
  )
  `,
];
