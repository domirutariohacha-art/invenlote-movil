// Notificaciones del celular (como las de WhatsApp) para avisar lo que se acabó.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export async function notificar(textos: string[], titulo?: string): Promise<void> {
  if (!Capacitor.isNativePlatform() || textos.length === 0) return;
  try {
    let { display } = await LocalNotifications.checkPermissions();
    if (display !== 'granted') ({ display } = await LocalNotifications.requestPermissions());
    if (display !== 'granted') return;
    const cuerpo = textos.length === 1 ? textos[0] : `${textos.slice(0, 3).join(' · ')}${textos.length > 3 ? ` y ${textos.length - 3} más` : ''}`;
    await LocalNotifications.schedule({ notifications: [{
      id: Math.floor(Date.now() % 2_000_000_000), title: titulo ?? (textos.length === 1 ? 'InvenLote: hay que pedir' : `InvenLote: ${textos.length} productos por pedir`),
      body: cuerpo, smallIcon: 'ic_stat_invenlote', iconColor: '#005198', // el cubo de la app, no la «i»
    }] });
  } catch { /* sin notificaciones: igual se ve el aviso dentro de la app */ }
}
