package co.invenlote.app;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Primero Capacitor cambia del tema de arranque (el de la imagen de carga) al tema normal.
        // Si edge-to-edge se activa antes, Android arma la ventana con el tema de arranque y sale
        // una barra de título con la imagen de carga aplastada.
        super.onCreate(savedInstanceState);
        // La app dibuja de borde a borde (detrás de la barra de estado y de la de navegación o gestos).
        // Las zonas seguras (systemBars + displayCutout + teclado) las mide el plugin SystemBars de Capacitor.
        EdgeToEdge.enable(this);
        // si el WebView es viejo (< 140), Capacitor deja un margen nativo: que se vea del azul de la barra de estado
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#003A73"));
    }
}
