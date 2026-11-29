-- Tipo de membresía por cliente: HYROX, Spinning o HYROX + Spinning.
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de desplegar la app.
-- Hasta que se corra esta migración, el tipo de membresía solo se guarda en
-- el dispositivo (la app sigue funcionando igual); al correrla, los tipos
-- empiezan a guardarse en la base compartida. Los datos existentes no se
-- tocan: el relleno solo actúa donde aún no hay tipo asignado.
alter table members add column if not exists membership_type text;

-- Relleno desde el objetivo actual (solo donde aún no hay tipo).
update members set membership_type = 'HYROX' where membership_type is null and goal ilike 'hyrox';
update members set membership_type = 'Spinning' where membership_type is null and goal ilike 'spinning';
