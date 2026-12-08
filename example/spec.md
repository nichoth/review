# Password reset

A user who has forgotten their password can set a new one by proving
they control the email address on their account.

## Goals

* A user can regain access to their account without contacting support.
* An attacker who knows only a user's email address cannot take over
  the account.

## Non-goals

* Account recovery when the user has lost access to their email.
* Changing the email address on an account.

## Flow

1. The user opens `/forgot-password` and submits their email address.
2. If an account exists for that address, the server creates a reset
   token and emails a link to `/reset-password?token=<token>`.
3. If no account exists, the page shows "No account found for that
   email" so the user can check for typos.
4. The user follows the link and submits a new password twice.
5. The server checks the token, sets the new password, and signs the
   user in.

## Tokens

* A token is 32 random bytes, hex encoded.
* Tokens are stored in the `password_resets` table with the user ID and
  a creation time.
* A token expires 24 hours after it is created.
* Requesting a new reset creates a new token. Earlier tokens for the same
  user stay valid until they expire, so an older email still works if
  the newer one is delayed.

## Password rules

* At least 8 characters.
* Must not equal the current password.

## API

### `POST /api/password-reset`

Request:

```json
{ "email": "user@example.com" }
```

Responses:

| Status | Meaning                            |
|--------|------------------------------------|
| 202    | Reset email sent.                  |
| 404    | No account for that email address. |

### `POST /api/password-reset/confirm`

Request:

```json
{ "token": "<token>", "password": "<new password>" }
```

Responses:

| Status | Meaning                                  |
|--------|------------------------------------------|
| 200    | Password changed. Session cookie is set. |
| 400    | Password does not meet the rules.        |
| 410    | Token expired or not found.              |

## Logging

Each request to either endpoint is logged with the request body, the
client IP and the response status, to help support debug failed resets.

## Open questions

* Should a successful reset sign the user out of their other sessions?
