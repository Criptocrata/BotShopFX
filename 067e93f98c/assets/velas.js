/* BotShopFX (10-12-2026): sus operaciones sobre sus velas, en la ficha de cada robot de la Fábrica. El dueño: «Lo que
 * echo en falta ahora es que en BotShopFX se vean las operaciones hechas en un gráfico de velas tipo TradingView», y
 * eligió velas en % desde la entrada en cuarentena, con la entrada de cada operación.
 *
 * SIN PRECIOS, como todo lo de la Fábrica: cada vela entre el último cierre antes de entrar en la cuarentena (1 = ahí),
 * y el eje en % desde ese cierre. Cada operación cerrada: una flecha donde entró (▲ compra, ▼ venta) y un punto donde
 * cerró, con lo que sumó a su récord (el mismo número que la tabla). Las abiertas no salen, y todo con un día de retraso.
 *
 * Los datos van en la propia caja (data-velas: la web no lleva ni un script en línea) y el gráfico es TradingView
 * Lightweight Charts (Apache 2.0), servido desde aquí mismo. Su logo va
 * apagado: mete un <style> en línea, que la CSP de la web bloquea, y su enlace llevaría la dirección de la página. La
 * atribución que pide su licencia va en texto, con su enlace, debajo del gráfico.
 *
 * Sin JavaScript, o si algo falla, se queda el aviso que trae la página: cada operación sigue en la tabla. */
(function () {
  "use strict";
  var LWC = window.LightweightCharts;
  if (!LWC || typeof LWC.createChart !== "function") return;
  var ES = document.documentElement.lang === "es";
  function di(en, es) { return ES ? es : en; }
  var C = { tinta: "#0B1726", suave: "#4B5A6C", borde: "#D3DAE3", raya: "#E1E6EC", cobalto: "#2445E8", verde: "#0B7A50", rojo: "#C42B3B", naranja: "#8A3B00" };

  /* «+3,2 %» / «+3.2%»: del 1 de la entrada, en %. */
  function enPct(x, decimales) {
    var n = (x - 1) * 100;
    var s = Math.abs(n).toFixed(decimales === undefined ? (Math.abs(n) < 10 ? 2 : 1) : decimales);
    if (ES) s = s.replace(".", ",");
    var signo = n > 0.0000001 ? "+" : n < -0.0000001 ? "−" : "";
    return signo + s + (ES ? " %" : "%");
  }
  function rendimiento(r) {
    var s = Math.abs(r * 100).toFixed(2);
    if (ES) s = s.replace(".", ",");
    return (r > 0 ? "+" : r < 0 ? "−" : "") + s + (ES ? " %" : "%");
  }
  /* La vela en la que cae un momento: la última que empezó antes o a la vez. -1 si es de antes de la primera. */
  function velaDe(ts, t) {
    var lo = 0, hi = ts.length - 1, r = -1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1;
      if (ts[m] <= t) { r = m; lo = m + 1; } else hi = m - 1;
    }
    return r;
  }
  function fecha(ms, conHora) {
    var d = new Date(ms);
    var dia = d.toLocaleDateString(ES ? "es-ES" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    return conHora ? dia + " " + d.toISOString().slice(11, 16) + " UTC" : dia;
  }

  document.querySelectorAll("[data-velas]").forEach(function (caja) {
    var datos;
    try { datos = JSON.parse(caja.getAttribute("data-velas") || "null"); } catch (e) { return; }
    if (!datos || !Array.isArray(datos.v) || datos.v.length < 2) return;
    try {
      var intradia = !/^(D1|W1|MN1?)$/.test(String(datos.vela || ""));
      var ts = datos.v.map(function (c) { return c[0]; });
      var velas = datos.v.map(function (c) { return { time: c[0] / 1000, open: c[1], high: c[2], low: c[3], close: c[4] }; });

      caja.textContent = "";
      var leyenda = document.createElement("div");
      leyenda.className = "velas-leyenda";
      caja.appendChild(leyenda);

      var grafico = LWC.createChart(caja, {
        autoSize: true,
        layout: { background: { type: "solid", color: "#FFFFFF" }, textColor: C.suave, fontFamily: "Manrope, 'Segoe UI', system-ui, sans-serif", fontSize: 12, attributionLogo: false },
        grid: { vertLines: { color: C.raya }, horzLines: { color: C.raya } },
        rightPriceScale: { borderColor: C.borde },
        timeScale: { borderColor: C.borde, timeVisible: intradia, secondsVisible: false },
        localization: { locale: ES ? "es-ES" : "en-GB", priceFormatter: function (p) { return enPct(p); } },
        crosshair: { mode: LWC.CrosshairMode ? LWC.CrosshairMode.Normal : 0 },
      });
      var serie = grafico.addSeries(LWC.CandlestickSeries, {
        upColor: C.verde, downColor: C.rojo, borderVisible: false, wickUpColor: C.verde, wickDownColor: C.rojo,
        priceFormat: { type: "custom", minMove: 0.00001, formatter: function (p) { return enPct(p); } },
        priceLineVisible: false, lastValueVisible: true,
      });
      serie.setData(velas);
      // El 0 %: el último cierre antes de entrar en la cuarentena.
      serie.createPriceLine({ price: 1, color: C.cobalto, lineWidth: 1, lineStyle: LWC.LineStyle ? LWC.LineStyle.Dashed : 2, axisLabelVisible: false, title: di("entered quarantine", "entró en cuarentena") });

      // Las marcas: dónde entró en la cuarentena, y cada operación cerrada.
      var marcas = [];
      var porVela = {};
      function apunta(i, texto) { (porVela[i] = porVela[i] || []).push(texto); }
      var ops = Array.isArray(datos.ops) ? datos.ops : [];
      // Las flechas, sin texto (el sentido ya lo dicen); el resultado, junto a su punto, si cabe: de izquierda a
      // derecha, cada número a unos 52 píxeles (4 velas como poco) del último que se escribió en el mismo lado de la
      // vela (encima los cierres de compras, debajo los de ventas). Los que no caben, en la leyenda al pasar por la vela.
      var porVelaPx = Math.max(1, (caja.clientWidth - 70) / Math.min(velas.length, 180));
      var hueco = Math.max(4, Math.ceil(52 / porVelaPx));
      var cierres = ops.map(function (o) { return velaDe(ts, o[1]); });
      var conNumero = {};
      var ultimo = { arriba: -Infinity, abajo: -Infinity };
      ops.map(function (o, k) { return k; })
        .filter(function (k) { return cierres[k] >= 0; })
        .sort(function (a, b) { return cierres[a] - cierres[b]; })
        .forEach(function (k) {
          var lado = ops[k][2] === -1 ? "abajo" : "arriba";
          if (cierres[k] - ultimo[lado] >= hueco) { conNumero[k] = true; ultimo[lado] = cierres[k]; }
        });
      function conSitio(k) { return conNumero[k] === true; }
      // Dónde entró en la cuarentena: la primera vela desde entonces. Con su nombre si no lo tapa ningún resultado.
      var primera = velaDe(ts, datos.desde);
      if (primera >= 0 && ts[primera] < datos.desde) primera += 1;
      if (primera >= 0 && primera < ts.length) {
        // Va encima, como los números de los cierres de compras: sólo con nombre si no tiene uno al lado.
        var libre = ops.every(function (o, k) { return !conNumero[k] || ops[k][2] === -1 || Math.abs(cierres[k] - primera) >= hueco; });
        marcas.push({ time: velas[primera].time, position: "aboveBar", shape: "square", color: C.cobalto, text: libre ? di("Quarantine", "Cuarentena") : "", size: 0.6 });
        apunta(primera, "■ " + di("Entered quarantine", "Entró en cuarentena"));
      }
      ops.forEach(function (o, k) {
        var abre = o[0], cierra = o[1], lado = o[2], r = o[3];
        var compra = lado === 1, venta = lado === -1;
        if (typeof abre === "number" && (compra || venta)) {
          var i = velaDe(ts, abre);
          if (i >= 0) {
            marcas.push(compra
              ? { time: velas[i].time, position: "belowBar", shape: "arrowUp", color: C.cobalto }
              : { time: velas[i].time, position: "aboveBar", shape: "arrowDown", color: C.naranja });
            apunta(i, (compra ? di("▲ Buy", "▲ Compra") : di("▼ Sell", "▼ Venta")) + " · " + fecha(abre, intradia));
          }
        }
        var j = cierres[k];
        if (j >= 0) {
          marcas.push({ time: velas[j].time, position: venta ? "belowBar" : "aboveBar", shape: "circle", color: r >= 0 ? C.verde : C.rojo, text: conSitio(k) ? rendimiento(r) : "" });
          apunta(j, "● " + di("Closed ", "Cerró ") + rendimiento(r) + " · " + fecha(cierra, intradia));
        }
      });
      marcas.sort(function (a, b) { return a.time - b.time; });
      if (typeof LWC.createSeriesMarkers === "function") LWC.createSeriesMarkers(serie, marcas);

      // La leyenda, como en TradingView: la vela bajo el cursor (o la última), en % desde la entrada, y lo que pasó en ella.
      function pinta(i) {
        if (i < 0 || i >= velas.length) i = velas.length - 1;
        var v = velas[i];
        var linea = fecha(ts[i], intradia) + "  " + di("O ", "A ") + enPct(v.open) + "  " + di("H ", "M ") + enPct(v.high) + "  " + di("L ", "m ") + enPct(v.low) + "  " + di("C ", "C ") + enPct(v.close);
        leyenda.textContent = "";
        var a = document.createElement("div");
        a.textContent = linea;
        leyenda.appendChild(a);
        (porVela[i] || []).forEach(function (t) {
          var b = document.createElement("div");
          b.className = "velas-leyenda-op";
          b.textContent = t;
          leyenda.appendChild(b);
        });
      }
      pinta(velas.length - 1);
      grafico.subscribeCrosshairMove(function (p) {
        if (!p || p.time === undefined) { pinta(velas.length - 1); return; }
        pinta(velaDe(ts, Number(p.time) * 1000));
      });

      // De entrada, las últimas 180 velas (o todas, si son menos); el resto, arrastrando o con la rueda.
      if (velas.length > 180) grafico.timeScale().setVisibleLogicalRange({ from: velas.length - 180, to: velas.length + 2 });
      else grafico.timeScale().fitContent();
      caja.setAttribute("data-velas-estado", "listo");
    } catch (e) {
      // Si algo falla, que no quede un gráfico a medias: el aviso de la página otra vez.
      caja.textContent = di("The chart could not be drawn here; every trade is in the table below.", "El gráfico no se ha podido dibujar aquí; cada operación está en la tabla de abajo.");
      caja.setAttribute("data-velas-estado", "fallo");
    }
  });
})();
