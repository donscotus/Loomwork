# Security checklist

- [x] secrets only in env vars
- [x] server checks every input with zod
- [x] access checked on reads and writes, tested with a second member and an outsider
- [x] rate limits on sign-up, sign-in, reset, invites and API tokens
- [x] Google refresh tokens encrypted with AES-256-GCM, session and API tokens stored as hashes
- [x] requests from other sites refused
- [x] Google sign-in on an existing email clears the old password, sessions and tokens
- [x] account deletion
- [ ] email address check at sign-up. Not built. Invites do not depend on the address.
- [ ] privacy policy and terms pages. Write these before public launch.
- [ ] Google verification, if the app is External
