# Kantoor-Dashboard — PHP/Apache-container (dev)
FROM php:8.2-apache

# PHP-extensies + benodigde systeembibliotheken (via officiële installerscript).
COPY --from=mlocati/php-extension-installer:latest /usr/bin/install-php-extensions /usr/local/bin/
RUN install-php-extensions pdo_mysql mbstring zip curl gd intl fileinfo

# Composer voor vendor/ (runtime-dependencies: pdfparser, phpword, phpspreadsheet).
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Apache: mod_rewrite (voor .htaccess: .env-bescherming, HTTPS-redirect) + headers.
RUN a2enmod rewrite headers

# Entrypoint: .env.docker, wachten op MySQL, composer install, DB-provisioning.
COPY docker-entrypoint.sh /usr/local/bin/kantoor-entrypoint
RUN chmod +x /usr/local/bin/kantoor-entrypoint

ENV COMPOSER_ALLOW_SUPERUSER=1

ENTRYPOINT ["/usr/local/bin/kantoor-entrypoint"]
CMD ["apache2-foreground"]
