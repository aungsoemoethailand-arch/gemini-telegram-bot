# Migrations

Migrations `0011`–`0014` were applied to the production D1 database but
their files were not kept in this repository and are lost. Do **not**
re-apply or recreate them as runnable migrations: production already has
their schema, and the weekly D1 backup export (Drive folder
“Muse Telegram Bot Backup”) captures the resulting schema.

A fresh database built only from these files would therefore be missing
whatever `0011`–`0014` created; restore from the D1 backup instead of
replaying migrations from scratch.
