-- =====================================================================
-- InvenLote · esquema de la nube (Supabase, proyecto tienda-pos)
-- Se pega completo en Supabase › SQL Editor y se oprime Run. Se puede correr una sola vez.
--
-- Cómo funciona:
--  - Cada celular entra a Supabase (la administradora con correo; la tendera como usuario anónimo
--    después de escribir el código que le da la administradora).
--  - Las tablas están CERRADAS: nadie las lee ni las escribe directo. Todo pasa por las funciones
--    subir() y bajar(), que revisan que el celular sea de la tienda y le quitan los costos a la tendera.
--  - Cada vez que una fila cambia, recibe un número de versión nuevo; así cada celular baja solo lo nuevo.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tiendas y celulares ----------

create table public.tiendas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(nombre) between 1 and 80),
  dueno uuid not null,
  creado timestamptz not null default now()
);

-- Cada celular (usuario de Supabase) pertenece a una sola tienda.
create table public.miembros (
  uid uuid primary key,
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  rol text not null check (rol in ('ADMIN', 'CAJERO')),
  activo boolean not null default true,
  nombre_celular text not null default '' check (length(nombre_celular) <= 60),
  creado timestamptz not null default now()
);

create table public.codigos_vinculo (
  codigo text primary key,
  tienda_id uuid not null references public.tiendas(id) on delete cascade,
  rol text not null check (rol in ('ADMIN', 'CAJERO')),
  vence timestamptz not null,
  usado boolean not null default false,
  usado_por uuid,
  creado_por uuid not null
);

-- Para frenar a quien intente adivinar códigos
create table public.intentos_codigo (
  id bigint generated always as identity primary key,
  uid uuid not null,
  creado timestamptz not null default now()
);
create index intentos_codigo_uid on public.intentos_codigo (uid, creado);

-- ---------- Datos de la tienda (mismas columnas que en el celular) ----------

create sequence public.sync_version;

create table public.usuarios (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  nombre text not null, usuario text not null, rol text not null check (rol in ('ADMIN', 'CAJERO')),
  permisos text not null default '[]', activo int not null default 1, pin_hash text not null, dueno int not null default 0
);
create table public.categorias (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  nombre text not null
);
create table public.productos (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  nombre text not null, codigo text, categoria_id uuid, unidad text not null default 'UND',
  precio_venta bigint not null, costo bigint, stock_minimo numeric not null default 0, activo int not null default 1, foto text
);
create table public.turnos (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  usuario_id uuid not null, celular text not null default '', base bigint not null, abierto text not null,
  cerrado text, contado bigint, esperado bigint, diferencia bigint, nota text
);
create table public.ventas (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  numero text not null, turno_id uuid not null, usuario_id uuid not null, fecha text not null, total bigint not null,
  descuento bigint not null default 0, recibido bigint not null default 0, vueltas bigint not null default 0, cliente text
);
create table public.venta_lineas (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  venta_id uuid not null, producto_id uuid not null, nombre text not null, unidad text not null, cantidad numeric not null,
  precio_unit bigint not null, descuento bigint not null default 0, total bigint not null, costo_unit bigint
);
create table public.venta_pagos (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  venta_id uuid not null, medio text not null, valor bigint not null
);
create table public.anulaciones (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  venta_id uuid not null, usuario_id uuid not null, motivo text not null, fecha text not null
);
create table public.movimientos (
  id uuid primary key, tienda_id uuid not null references public.tiendas(id) on delete cascade,
  version bigint not null default 0, borrado int not null default 0, creado text not null, cambiado text not null,
  tipo text not null, producto_id uuid not null, cantidad numeric not null, costo_unit bigint, venta_id uuid,
  usuario_id uuid, motivo text, fecha text not null
);

-- Índices para bajar rápido lo nuevo de cada tienda
do $$
declare t text;
begin
  foreach t in array array['usuarios','categorias','productos','turnos','ventas','venta_lineas','venta_pagos','anulaciones','movimientos'] loop
    execute format('create index %I on public.%I (tienda_id, version)', t || '_tienda_version', t);
  end loop;
end $$;

-- ---------- Versión: cada inserción o cambio recibe un número nuevo ----------

create function public.poner_version() returns trigger language plpgsql set search_path = public as $$
begin
  new.version := nextval('public.sync_version');
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['usuarios','categorias','productos','turnos','ventas','venta_lineas','venta_pagos','anulaciones','movimientos'] loop
    execute format('create trigger poner_version before insert or update on public.%I for each row execute function public.poner_version()', t);
  end loop;
end $$;

-- La tendera no tiene los costos en su celular: la nube los completa con el costo actual del producto.
create function public.completar_costo() returns trigger language plpgsql set search_path = public as $$
begin
  if new.costo_unit is null then
    select p.costo into new.costo_unit from public.productos p where p.id = new.producto_id and p.tienda_id = new.tienda_id;
  end if;
  return new;
end $$;
create trigger completar_costo before insert on public.venta_lineas for each row execute function public.completar_costo();
create trigger completar_costo before insert on public.movimientos for each row execute function public.completar_costo();

-- ---------- Seguridad: todo cerrado ----------

do $$
declare t text;
begin
  foreach t in array array['tiendas','miembros','codigos_vinculo','intentos_codigo','usuarios','categorias','productos',
                           'turnos','ventas','venta_lineas','venta_pagos','anulaciones','movimientos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence public.sync_version from anon, authenticated;

-- ---------- Funciones que usa la app ----------

-- Tienda y rol de este celular (null si no está vinculado o lo desactivaron)
create function public.mi_miembro() returns public.miembros language sql stable security definer set search_path = public as $$
  select m.* from public.miembros m where m.uid = auth.uid() and m.activo
$$;

create function public.crear_tienda(p_nombre text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid;
begin
  if auth.uid() is null then raise exception 'Primero inicie sesión'; end if;
  if exists (select 1 from public.miembros where uid = auth.uid()) then
    raise exception 'Este celular ya pertenece a una tienda';
  end if;
  insert into public.tiendas (nombre, dueno) values (trim(p_nombre), auth.uid()) returning id into t;
  insert into public.miembros (uid, tienda_id, rol, nombre_celular) values (auth.uid(), t, 'ADMIN', 'Celular de la administradora');
  return t;
end $$;

-- Código de 8 números, al azar seguro, que vence en 15 minutos y sirve una sola vez.
-- Al generar uno nuevo se anulan los que no se usaron.
create function public.generar_codigo(p_rol text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  m public.miembros := public.mi_miembro();
  c text;
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede vincular celulares'; end if;
  if p_rol not in ('ADMIN', 'CAJERO') then raise exception 'Rol no válido'; end if;
  delete from public.codigos_vinculo where (tienda_id = m.tienda_id and not usado) or vence < now() - interval '1 day';
  loop
    c := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 100000000)::text, 8, '0');
    exit when not exists (select 1 from public.codigos_vinculo where codigo = c);
  end loop;
  insert into public.codigos_vinculo (codigo, tienda_id, rol, vence, creado_por)
  values (c, m.tienda_id, p_rol, now() + interval '15 minutes', m.uid);
  return c;
end $$;

-- Une este celular a la tienda del código. No lanza error al fallar (así el intento queda anotado):
-- devuelve {ok: false, error}. Máximo 5 intentos fallidos por celular y 300 en total cada 15 minutos.
create function public.vincular_celular(p_codigo text, p_nombre_celular text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  k public.codigos_vinculo;
  yo uuid := auth.uid();
begin
  if yo is null then raise exception 'Primero inicie sesión'; end if;
  -- si ya se vinculó con este código (se perdió la respuesta), se le contesta igual
  select * into k from public.codigos_vinculo where usado_por = yo order by vence desc limit 1;
  if k.codigo is not null and exists (select 1 from public.miembros where uid = yo and tienda_id = k.tienda_id and activo) then
    return jsonb_build_object('ok', true, 'tienda_id', k.tienda_id, 'rol', k.rol,
                              'tienda', (select nombre from public.tiendas where id = k.tienda_id));
  end if;
  if exists (select 1 from public.miembros where uid = yo) then
    return jsonb_build_object('ok', false, 'error', 'Este celular ya pertenece a una tienda');
  end if;
  delete from public.intentos_codigo where creado < now() - interval '15 minutes';
  if (select count(*) from public.intentos_codigo where uid = yo) >= 5
     or (select count(*) from public.intentos_codigo) >= 300 then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos. Espere 15 minutos.');
  end if;
  select * into k from public.codigos_vinculo
   where codigo = trim(coalesce(p_codigo, '')) and not usado and vence > now() for update;
  if k.codigo is null then
    insert into public.intentos_codigo (uid) values (yo);
    return jsonb_build_object('ok', false, 'error', 'Código no válido o vencido. Pídale uno nuevo a la administradora.');
  end if;
  update public.codigos_vinculo set usado = true, usado_por = yo where codigo = k.codigo;
  insert into public.miembros (uid, tienda_id, rol, nombre_celular)
  values (yo, k.tienda_id, k.rol, left(coalesce(trim(p_nombre_celular), ''), 60));
  return jsonb_build_object('ok', true, 'tienda_id', k.tienda_id, 'rol', k.rol,
                            'tienda', (select nombre from public.tiendas where id = k.tienda_id));
end $$;

-- Datos de la tienda de este celular
create function public.mi_tienda() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null then return null; end if;
  return jsonb_build_object('tienda_id', m.tienda_id, 'rol', m.rol,
                            'tienda', (select nombre from public.tiendas where id = m.tienda_id));
end $$;

create function public.mis_celulares() returns table (uid uuid, rol text, activo boolean, nombre_celular text, creado timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora ve los celulares'; end if;
  return query select x.uid, x.rol, x.activo, x.nombre_celular, x.creado
                 from public.miembros x where x.tienda_id = m.tienda_id order by x.creado;
end $$;

create function public.desvincular(p_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null or m.rol <> 'ADMIN' then raise exception 'Solo la administradora puede desvincular celulares'; end if;
  if p_uid = m.uid or p_uid = (select dueno from public.tiendas where id = m.tienda_id) then
    raise exception 'No puede desvincular este celular';
  end if;
  update public.miembros set activo = false where uid = p_uid and tienda_id = m.tienda_id;
end $$;

-- ---------- Sincronización ----------

-- Sube filas del celular. Devuelve cuántas recibió.
--  * ventas, líneas, pagos, anulaciones y movimientos no se cambian nunca: si ya están, se ignoran.
--  * productos, categorías, turnos y usuarios: gana el cambio más reciente (columna "cambiado").
--  * la tendera no cambia costos, no crea usuarios y de su usuario solo cambia el PIN.
create function public.subir(p_tabla text, p_filas jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
  f jsonb;
  n int := 0;
  dueno_fila uuid;
  es_admin boolean;
begin
  if m.uid is null then raise exception 'Este celular no está vinculado a ninguna tienda'; end if;
  if p_tabla not in ('usuarios','categorias','productos','turnos','ventas','venta_lineas','venta_pagos','anulaciones','movimientos') then
    raise exception 'Tabla desconocida: %', p_tabla;
  end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 500 then
    raise exception 'Envíe de a máximo 500 filas';
  end if;
  es_admin := m.rol = 'ADMIN';

  for f in select * from jsonb_array_elements(p_filas) loop
    if (f ->> 'tienda_id')::uuid is distinct from m.tienda_id then
      raise exception 'Ese dato no es de su tienda';
    end if;
    execute format('select tienda_id from public.%I where id = $1', p_tabla) into dueno_fila using (f ->> 'id')::uuid;
    if dueno_fila is not null and dueno_fila <> m.tienda_id then
      raise exception 'Ese dato no es de su tienda';
    end if;

    if p_tabla in ('ventas','venta_lineas','venta_pagos','anulaciones','movimientos') then
      if p_tabla = 'anulaciones' and not es_admin then
        raise exception 'Anular ventas solo se puede hacer en el celular de la administradora';
      end if;
      execute format('insert into public.%1$I select * from jsonb_populate_record(null::public.%1$I, $1) on conflict (id) do nothing',
                     p_tabla) using f;

    elsif p_tabla = 'usuarios' and not es_admin then
      -- la tendera solo puede cambiar el PIN de un cajero que ya existe
      if not exists (select 1 from public.usuarios u where u.id = (f ->> 'id')::uuid and u.tienda_id = m.tienda_id and u.rol = 'CAJERO') then
        raise exception 'Crear o cambiar usuarios solo se puede hacer en el celular de la administradora';
      end if;
      update public.usuarios u set pin_hash = f ->> 'pin_hash', cambiado = f ->> 'cambiado'
       where u.id = (f ->> 'id')::uuid and u.cambiado < f ->> 'cambiado';

    elsif p_tabla = 'productos' and not es_admin then
      -- la tendera no ve costos: se conserva el que había
      insert into public.productos select * from jsonb_populate_record(null::public.productos, f - 'costo')
      on conflict (id) do update set nombre = excluded.nombre, codigo = excluded.codigo, categoria_id = excluded.categoria_id,
        unidad = excluded.unidad, precio_venta = excluded.precio_venta, stock_minimo = excluded.stock_minimo,
        activo = excluded.activo, foto = excluded.foto, borrado = excluded.borrado, cambiado = excluded.cambiado
      where public.productos.cambiado < excluded.cambiado;

    else
      execute format(
        'insert into public.%1$I select * from jsonb_populate_record(null::public.%1$I, $1)
         on conflict (id) do update set (%2$s) = (%3$s) where public.%1$I.cambiado < excluded.cambiado',
        p_tabla,
        (select string_agg(quote_ident(column_name), ', ') from information_schema.columns
          where table_schema = 'public' and table_name = p_tabla and column_name not in ('id', 'tienda_id', 'version')),
        (select string_agg('excluded.' || quote_ident(column_name), ', ') from information_schema.columns
          where table_schema = 'public' and table_name = p_tabla and column_name not in ('id', 'tienda_id', 'version')))
      using f;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Baja lo que cambió después de la versión p_desde, en orden. A la tendera le quita los costos.
create function public.bajar(p_tabla text, p_desde bigint, p_limite int) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m public.miembros := public.mi_miembro();
begin
  if m.uid is null then raise exception 'Este celular no está vinculado a ninguna tienda'; end if;
  if p_tabla not in ('usuarios','categorias','productos','turnos','ventas','venta_lineas','venta_pagos','anulaciones','movimientos') then
    raise exception 'Tabla desconocida: %', p_tabla;
  end if;
  return query execute format(
    'select case when $3 then to_jsonb(t) else to_jsonb(t) - ''costo'' - ''costo_unit'' end
       from public.%I t where t.tienda_id = $1 and t.version > $2 order by t.version limit $4', p_tabla)
    using m.tienda_id, coalesce(p_desde, 0), m.rol = 'ADMIN', least(greatest(coalesce(p_limite, 200), 1), 1000);
end $$;

-- Solo los celulares con sesión pueden llamar estas funciones
do $$
declare f text;
begin
  foreach f in array array['mi_miembro()', 'crear_tienda(text)', 'generar_codigo(text)', 'vincular_celular(text, text)',
                           'mi_tienda()', 'mis_celulares()', 'desvincular(uuid)', 'subir(text, jsonb)', 'bajar(text, bigint, int)',
                           'poner_version()', 'completar_costo()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
  end loop;
  foreach f in array array['crear_tienda(text)', 'generar_codigo(text)', 'vincular_celular(text, text)', 'mi_tienda()',
                           'mis_celulares()', 'desvincular(uuid)', 'subir(text, jsonb)', 'bajar(text, bigint, int)'] loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
