import { Component, OnChanges, inject, input, output } from '@angular/core';
import { Api } from '../api';
import { Falla } from '../modelos';
import { fechaCorta, fechaLarga, haceCuanto } from '../util';
import { Galeria } from './galeria';
import { LIMITES } from '../limites';

function categoriaFoto(categoria: string) {
  if (categoria === 'Eléctrica') return 'Eléctrica';
  if (categoria === 'Electrónica' || categoria === 'HMI') return 'Electrónica';
  if (['Mecánica', 'Neumática', 'Hidráulica'].includes(categoria)) return 'Mecánica';
  return 'Otra';
}

@Component({
  selector: 'app-falla-detalle',
  imports: [Galeria],
  template: `
    @if (error) {
      <p class="form-error" role="alert">{{ error }}</p>
    }
    @if (!f) {
      <p class="muted">Cargando detalle…</p>
    } @else {
      <div class="detalle">
        @switch (estado(f)) {
          @case ('resuelta') {
            <p class="estado-banda" data-estado="resuelta">
              <svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>
              Solucionada{{ f.fecha_resolucion ? ' el ' + larga(f.fecha_resolucion) : '' }}
            </p>
          }
          @case ('intento') {
            <p class="estado-banda" data-estado="intento">
              <svg class="icon" aria-hidden="true"><use href="#i-wrench"></use></svg>
              Se intentó una solución, pero la falla sigue sin resolverse
            </p>
          }
          @default {
            <p class="estado-banda" data-estado="pendiente">
              <svg class="icon" aria-hidden="true"><use href="#i-clock"></use></svg>
              Todavía no tiene solución registrada
            </p>
          }
        }
        <div class="detalle-head">
          <div>
            <span class="issue-id">{{ f.codigo }}</span>
            <h3 class="titulo-falla">
              <svg class="icon" aria-hidden="true"><use href="#i-alert"></use></svg>{{ f.titulo }}
            </h3>
            <small class="subline">{{ f.maquina_nombre }}</small>
          </div>
          <div class="chips">
            <span class="tag">{{ f.categoria }}</span>
          </div>
        </div>

        <dl class="ficha">
          <div><dt>Fecha</dt><dd>{{ larga(f.fecha_deteccion) }} <small class="subline">{{ hace(f.fecha_deteccion) }}</small></dd></div>
          <div><dt>Categoría</dt><dd>{{ f.categoria }}</dd></div>
          <div>
            <dt>Código de alarma</dt>
            <dd>
              @if (f.codigo_alarma) {
                <span class="codigo-grande">{{ f.codigo_alarma }}</span>
              } @else {
                <span class="muted">Sin código</span>
              }
            </dd>
          </div>
        </dl>

        <!-- Sólo consulta: editar y borrar están en los iconos de la tabla de fallas. -->
        <h4 class="titulo-solucion">
          <svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>
          Soluciones aplicadas ({{ f.soluciones_lista?.length ?? 0 }})
        </h4>
        @for (s of f.soluciones_lista ?? []; track s.id) {
            <article class="solucion" [class.no-efectiva]="!s.efectiva">
              <div class="solucion-head">
                <span class="tag" [class.green]="s.efectiva">{{ s.efectiva ? 'Efectiva' : 'No efectiva' }}</span>
                <small>{{ fecha(s.fecha) }}
                  @if (s.costo) { · Costo {{ s.costo }} }
                </small>
              </div>
              <p class="texto">{{ s.descripcion }}</p>
              @if (s.repuestos) { <p><b>Repuestos:</b> {{ s.repuestos }}</p> }
              @if (s.herramientas) { <p><b>Herramientas:</b> {{ s.herramientas }}</p> }
            </article>
        } @empty {
          <p class="muted">Todavía no se registró ninguna solución.</p>
        }

        @if (f.causa_raiz) {
          <h4>Causa probable</h4>
          <p class="texto">{{ f.causa_raiz }}</p>
        }

        <h4>Fotos y documentos de la falla ({{ f.adjuntos_lista?.length ?? 0 }})</h4>
        <app-galeria [soloLectura]="!puedeGestionar" [adjuntos]="f.adjuntos_lista ?? []" [fallaId]="f.id" [maquinaId]="f.maquina_id"
                     [categoriaInicial]="catFoto(f.categoria)" [conPestanas]="false" [maximo]="maxFotos" (cambio)="recargar()" />
      </div>
    }
  `,
})
export class FallaDetalle implements OnChanges {
  protected readonly api = inject(Api);
  readonly permitirGestion = input(false);

  get puedeGestionar() {
    return this.permitirGestion() && this.api.esAdmin();
  }

  readonly fallaId = input.required<number>();
  readonly cambio = output<void>();

  f: Falla | null = null;
  error = '';

  readonly fecha = fechaCorta;
  readonly larga = fechaLarga;
  readonly hace = haceCuanto;

  estado(f: Falla) {
    if (f.estado === 'Resuelta') return 'resuelta';
    return f.soluciones_lista?.length ? 'intento' : 'pendiente';
  }
  readonly catFoto = categoriaFoto;
  readonly maxFotos = LIMITES.adjunto.por_falla;

  ngOnChanges() {
    void this.cargar();
  }

  private async cargar() {
    try {
      this.f = await this.api.get<Falla>(`/fallas/${this.fallaId()}`);
      this.error = '';
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo cargar la falla');
    }
  }

  async recargar() {
    await this.cargar();
    this.cambio.emit();
  }
}
