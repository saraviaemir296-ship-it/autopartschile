# Tarifas de despacho en el Celerio (borrador para revisar ANTES de tocar el sitio)

**Supuestos (los aprobaste el 08-12):** 16 km/L · bencina 93 a $1.300/L · tu hora a $8.000 · 25 km/h promedio + 15 min por entrega · ida y vuelta · margen 20% · mínimo $5.000 · redondeo hacia arriba a $1.000 · TAG $0 (sumar si la ruta usa autopista) · retiro en local $0 · regiones: Starken por pagar.

**Distancias:** ruta real por calles (OSRM) desde Av. Lo Blanco 1072 hasta un punto central aproximado de cada comuna (estimado: el punto de destino es el centro aproximado, no la dirección del cliente).

Fórmula: `tarifa = máx(5.000, redondeo_1000((km_ida×2 ÷ 16 × 1.300 + (km_ida×2 ÷ 25 + 0,25) × 8.000) × 1,20))`

| Comuna | km ida | min ida | Tarifa |
|---|---|---|---|
| La Pintana | 1.9 | 3 | $5.000 |
| El Bosque | 5.1 | 8 | $8.000 |
| San Bernardo | 6.4 | 10 | $9.000 |
| San Ramón | 7.8 | 13 | $10.000 |
| La Granja | 9.2 | 11 | $12.000 |
| La Cisterna | 9.2 | 15 | $12.000 |
| Puente Alto | 9.5 | 13 | $12.000 |
| La Florida | 11.3 | 13 | $14.000 |
| San Miguel | 13.0 | 21 | $15.000 |
| San Joaquín | 14.4 | 20 | $17.000 |
| Pirque | 15.2 | 23 | $18.000 |
| Lo Espejo | 15.8 | 17 | $18.000 |
| Macul | 16.2 | 19 | $18.000 |
| Calera de Tango | 17.5 | 24 | $20.000 |
| Padre Hurtado | 18.9 | 31 | $21.000 |
| Pedro Aguirre Cerda | 19.7 | 22 | $22.000 |
| Peñalolén | 20.6 | 24 | $23.000 |
| Cerrillos | 21.0 | 22 | $23.000 |
| Ñuñoa | 21.0 | 22 | $23.000 |
| Maipú | 23.3 | 26 | $25.000 |
| La Reina | 23.5 | 26 | $26.000 |
| Providencia | 24.5 | 28 | $27.000 |
| Las Condes | 25.7 | 29 | $28.000 |
| Estación Central | 25.8 | 27 | $28.000 |
| Santiago | 26.7 | 29 | $29.000 |
| Quinta Normal | 27.8 | 28 | $30.000 |
| Vitacura | 27.9 | 31 | $30.000 |
| Independencia | 28.0 | 29 | $30.000 |
| Peñaflor | 28.0 | 38 | $30.000 |
| Lo Prado | 29.3 | 31 | $31.000 |
| Recoleta | 30.5 | 34 | $32.000 |
| Pudahuel | 30.6 | 30 | $32.000 |
| Buin | 30.6 | 26 | $32.000 |
| Cerro Navia | 31.4 | 34 | $33.000 |
| Conchalí | 33.3 | 35 | $35.000 |
| Renca | 33.5 | 33 | $35.000 |
| Huechuraba | 34.2 | 37 | $36.000 |
| San José de Maipo | 34.9 | 49 | $37.000 |
| Lo Barnechea | 35.7 | 41 | $37.000 |
| Talagante | 37.1 | 43 | $39.000 |
| Paine | 37.5 | 30 | $39.000 |
| Quilicura | 39.4 | 36 | $41.000 |
| El Monte | 44.3 | 50 | $46.000 |
| Isla de Maipo | 51.9 | 48 | $53.000 |
| Lampa | 53.5 | 54 | $54.000 |
| Colina | 55.4 | 51 | $56.000 |
| Curacaví | 64.4 | 53 | $65.000 |
| Melipilla | 65.7 | 65 | $66.000 |
| María Pinto | 73.2 | 67 | $73.000 |
| Tiltil | 84.6 | 77 | $84.000 |
| San Pedro | 105.4 | 106 | $104.000 |
| Alhué | 131.1 | 134 | $129.000 |
