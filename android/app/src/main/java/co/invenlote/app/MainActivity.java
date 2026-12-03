package co.invenlote.app;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // La app dibuja de borde a borde (detrás de la barra de estado y de la de navegación o gestos).
        // Las zonas seguras (systemBars + displayCutout + teclado) las mide el plugin SystemBars de Capacitor.
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
        // si el WebView es viejo (< 140), Capacitor deja un margen nativo: que se vea del azul de la barra de estado
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#003A73"));
    }
}
