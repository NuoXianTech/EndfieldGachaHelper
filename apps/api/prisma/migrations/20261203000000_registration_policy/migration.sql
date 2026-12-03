CREATE TABLE `RegistrationPolicy` (
    `id` VARCHAR(191) NOT NULL,
    `registrationEnabled` BOOLEAN NOT NULL DEFAULT true,
    `turnstileEnabled` BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
