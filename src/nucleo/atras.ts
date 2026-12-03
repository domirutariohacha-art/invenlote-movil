// Qué hace el botón (o el gesto) de volver de Android: cierra lo que esté más arriba.
// Prioridades: 3 = ventana que sube desde abajo, 2 = pantalla con flecha de volver, 1 = pestaña del menú.
// Entre iguales gana la que se abrió de último. Si no hay nada, la app se va al fondo.
export class PilaAtras {
  private manejadores: { prioridad: number; orden: number; f: () => void }[] = [];
  private contador = 0;

  /** Registra qué hacer al volver; devuelve la función para quitarlo. */
  poner(prioridad: number, f: () => void): () => void {
    const m = { prioridad, orden: this.contador++, f };
    this.manejadores.push(m);
    return () => {
      this.manejadores = this.manejadores.filter((x) => x !== m);
    };
  }

  /** Hace el "volver" de lo de más arriba. false si no había nada (entonces la app se va al fondo). */
  atras(): boolean {
    if (this.manejadores.length === 0) return false;
    const arriba = this.manejadores.reduce((a, b) => (b.prioridad > a.prioridad || (b.prioridad === a.prioridad && b.orden > a.orden) ? b : a));
    arriba.f();
    return true;
  }
}
