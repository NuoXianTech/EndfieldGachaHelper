ALTER TABLE `RegistrationPolicy`
  ADD COLUMN `loginTurnstileEnabled` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `resetTurnstileEnabled` BOOLEAN NOT NULL DEFAULT false;
