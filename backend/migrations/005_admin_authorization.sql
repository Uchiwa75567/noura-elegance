CREATE SCHEMA administration;
CREATE TABLE administration.admins (
 auth_user_id text PRIMARY KEY CHECK (length(auth_user_id) BETWEEN 1 AND 255),
 enabled boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
REVOKE ALL ON SCHEMA administration FROM PUBLIC;
REVOKE ALL ON TABLE administration.admins FROM PUBLIC;
