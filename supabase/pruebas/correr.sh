#!/bin/sh
# Crea una base vacía, imita Supabase, aplica el esquema y corre las pruebas.
set -e
cd "$(dirname "$0")"
PG="psql -h ${PGHOST:-/tmp/pg} -p ${PGPORT:-5433} -U postgres -v ON_ERROR_STOP=1 -q"
$PG -d postgres -c 'drop database if exists invenlote_prueba' -c 'create database invenlote_prueba'
$PG -d invenlote_prueba -f simular_supabase.sql
$PG -d invenlote_prueba -f ../001_esquema.sql -f ../002_fase2.sql -f ../003_tanda3.sql -f ../004_tanda3b.sql -f ../005_categorias_lotes.sql -f ../006_pacas.sql -f ../007_panel_proveedor.sql -f ../008_soporte.sql -f ../009_compras_anular.sql -f ../010_costo_aprox.sql -f ../011_catalogo_comun.sql -f ../012_modo_conteo.sql -f ../013_codigo_proveedor.sql -f ../014_foto_paca.sql -f ../015_catalogo_automatico.sql -f ../016_catalogo_en_el_celular.sql -f ../017_catalogo_sin_rebajar.sql -f ../018_modo_familia.sql -f ../019_familia_google.sql -f ../020_devoluciones.sql -f ../021_entrar_con_correo.sql -f ../022_pagina_web.sql -f ../023_cliente_google.sql -f ../024_ficha_web.sql -f ../025_empezar_de_cero.sql
$PG -d invenlote_prueba -f rls.sql
