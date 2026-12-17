import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Falla, Maquina } from '../modelos';
import { FallaDetalle } from '../componentes/falla-detalle';
import { FallaForm } from '../componentes/falla-form';
import { Galeria } from '../componentes/galeria';
import { MaquinaForm } from '../componentes/maquina-form';
import { Modal } from '../componentes/modal';
import { Paginador, paginar } from '../componentes/paginador';
import { LIMITES, POR_PAGINA } from '../limites';
import { fechaCorta } from '../util';

/** Texto de búsqueda de cada falla, calculado una sola vez por objeto. */
const textos = new WeakMap<Falla, string>();
function textoBusqueda(f: Falla) {
  let t = textos.get(f);
  if (t === undefined) {
    t = [f.codigo, f.codigo_alarma, f.titulo, f.descripcion, f.causa_raiz, f.ultima_solucion, f.responsable]
      .filter(Boolean).join(' ').toLowerCase();
    textos.set(f, t);
  }
  return t;
}

type Pestana = 'registro' | 'documentacion';

@Component({
  selector: 'app-maquina-detalle-page',
  imports: [FormsModule, RouterLink, FallaDetalle, FallaForm, Galeria, MaquinaForm, Modal, Paginador],
  template: `
    <a class="volver" routerLink="/maquinaria">← Volver a maquinaria</a>

    @if (error) {
      <p class="form-error" role="alert">{{ error }}</p>
    }

    @if (m(); as m) {
      <div class="module-title">
        <div>
          <span class="eyebrow">{{ m.departamento || 'Sin departamento' }} · {{ m.area || 'Área no indicada' }}</span>
          <h1>{{ m.nombre }}</h1>
          <p>{{ m.total_fallas }} falla{{ m.total_fallas === 1 ? '' : 's' }} registrada{{ m.total_fallas === 1 ? '' : 's' }}</p>
        </div>
        @if (api.esAdmin()) {
          <div class="row-actions">
            <button type="button" (click)="editando = true">Editar máquina</button>
            <button type="button" class="danger" (click)="borrar(m)">Borrar máquina</button>
          </div>
        }
      </div>

      @if (editando) {
        <app-modal [titulo]="'Editar ' + (m.codigo || m.nombre)" [subtitulo]="m.nombre" (cerrar)="editando = false">
          <app-maquina-form [maquina]="m" (guardado)="editando = false; cargar()" (cancelar)="editando = false" />
        </app-modal>
      }
      @if (editandoFalla; as ef) {
        <app-modal [titulo]="'Editar falla ' + ef.codigo" [subtitulo]="m.nombre"
                   (cerrar)="editandoFalla = null">
          <app-falla-form [falla]="ef" [maquinaId]="m.id" (guardado)="editandoFalla = null; cargar()"
                           (cancelar)="editandoFalla = null" />
        </app-modal>
      }
      @if (detalleFalla; as df) {
        <app-modal [titulo]="'Falla ' + df.codigo" [subtitulo]="m.nombre" tamano="ancho"
                   (cerrar)="detalleFalla = null">
          <app-falla-detalle [permitirGestion]="true" [fallaId]="df.id" (cambio)="cargar()" />
        </app-modal>
      }

      <section class="module-card ficha-equipo">
        <h2>Información de la máquina</h2>
        <div class="ficha-equipo-layout">
          <div class="ficha-equipo-datos">
            <div class="ficha-col">
              <h4>Datos de la máquina y de servicios</h4>
              <dl class="ficha">
                <div><dt>Departamento</dt><dd>{{ m.departamento || '—' }}</dd></div>
                <div><dt>Área</dt><dd>{{ m.area || '—' }}</dd></div>
                <div class="dos"><dt>Equipo</dt><dd>{{ m.nombre }}</dd></div>
                <div><dt>Código de máquina</dt><dd>{{ m.codigo || 'Sin código' }}</dd></div>
                <div><dt>Marca</dt><dd>{{ m.marca || '—' }}</dd></div>
                <div><dt>Modelo</dt><dd>{{ m.modelo || '—' }}</dd></div>
                <div><dt>Serie</dt><dd>{{ m.num_serie || '—' }}</dd></div>
                <div><dt>Capacidad</dt><dd>{{ m.capacidad || '—' }}</dd></div>
                <div><dt>Ref. (POE)</dt><dd>{{ m.poe || '—' }}</dd></div>
                <div><dt>Año de fabricación</dt><dd>{{ m.anio || '—' }}</dd></div>
                <div><dt>Tensión de alimentación</dt><dd>{{ m.tension || '—' }}</dd></div>
                <div><dt>Tensión de mando</dt><dd>{{ m.tension_mando || '—' }}</dd></div>
                <div><dt>Corriente nominal</dt><dd>{{ m.corriente || '—' }}</dd></div>
                <div><dt>Potencia</dt><dd>{{ m.potencia || '—' }}</dd></div>
                <div><dt>Presión de aire</dt><dd>{{ m.presion_aire || '—' }}</dd></div>
                <div><dt>Presión de vapor</dt><dd>{{ m.presion_vapor || '—' }}</dd></div>
                <div><dt>Presión hidráulica</dt><dd>{{ m.presion_hidraulica || '—' }}</dd></div>
              </dl>
            </div>
          </div>
          <div class="ficha-equipo-fotos">
            <h4>Fotos del equipo</h4>
            <app-galeria [adjuntos]="fotosEquipo()" [maquinaId]="m.id" [maximo]="limiteFotos" [soloFotos]="true" [conPestanas]="false"
                         categoriaInicial="Ficha técnica" (cambio)="cargar()" />
          </div>
        </div>

        <div class="tabs" role="tablist" aria-label="Secciones de la máquina">
          <button type="button" role="tab" [attr.aria-selected]="tab === 'registro'" [class.activo]="tab === 'registro'"
                  (click)="tab = 'registro'">
            <svg class="icon" aria-hidden="true"><use href="#i-alert"></use></svg>Historial de fallas
          </button>
          <button type="button" role="tab" [attr.aria-selected]="tab === 'documentacion'" [class.activo]="tab === 'documentacion'"
                  (click)="tab = 'documentacion'">
            <svg class="icon" aria-hidden="true"><use href="#i-board"></use></svg>Documentación
          </button>
        </div>

        @if (tab === 'registro') {

          <div class="tabla-titulo">
            <h2>Historial de fallas</h2>
            <div class="segmento" role="radiogroup" aria-label="Filtrar por solución">
              @for (s of segmentos; track s.valor) {
                <button type="button" role="radio" [attr.aria-checked]="estado() === s.valor" [class.activo]="estado() === s.valor"
                        [attr.data-tipo]="s.clave" (click)="estado.set(s.valor); pagina.set(1)">
                  {{ s.texto }} <span class="segmento-n">{{ conteo()[s.clave] }}</span>
                </button>
              }
            </div>
          </div>
          <div class="filtros-fila filtros-tabla">
            <label class="buscador-icono">
              <svg class="icon" aria-hidden="true"><use href="#i-search"></use></svg>
              <input type="search" placeholder="Buscar por código de alarma, falla o solución…"
                     aria-label="Buscar en las fallas de esta máquina" [(ngModel)]="q" (ngModelChange)="pagina.set(1)">
            </label>
            <select aria-label="Filtrar por código de alarma" [(ngModel)]="conAlarma" (ngModelChange)="pagina.set(1)">
              <option value="">Con y sin código</option>
              <option value="con">Con código</option>
              <option value="sin">Sin código</option>
            </select>
          </div>
          <div class="tabla-scroll">
            <table class="data-table tabla-fallas">
              <thead>
                <tr>
                  <th>N.º de fallas</th>
                  <th class="opcional">Código de alarma</th>
                  <th class="th-falla">Falla / error</th>
                  <th class="th-solucion">Solución aplicada</th>
                  <th>Causa probable</th>
                  <th>Categoría</th>
                  <th class="th-acciones">Acciones</th>
                </tr>
              </thead>
              <tbody>
                @for (f of fallasPagina(); track f.id; let i = $index) {
                  <tr [attr.data-estado]="estadoFila(f)" [class.abierta]="detalleFalla?.id === f.id">
                    <td>{{ (pagina() - 1) * porPagina() + i + 1 }}</td>
                    <td class="opcional">
                      @if (f.codigo_alarma) {
                        <span class="codigo-alarma">{{ f.codigo_alarma }}</span>
                      } @else {
                        <span class="tag blue">Sin código</span>
                      }
                    </td>
                    <td>
                      <div class="celda-falla">
                        <svg class="icon" aria-hidden="true"><use href="#i-alert"></use></svg>
                        <div>
                          <strong>{{ f.titulo }}</strong>
                        </div>
                      </div>
                    </td>
                    <td class="solucion-celda">
                      @if (f.ultima_solucion) { <span class="recorte">{{ f.ultima_solucion }}</span> } @else { <span class="sol-pendiente"><svg class="icon" aria-hidden="true"><use href="#i-clock"></use></svg>Sin solución</span> }
                    </td>
                    <td class="opcional solucion-celda">
                      @if (f.causa_raiz) { <span class="recorte">{{ f.causa_raiz }}</span> } @else { <span class="muted">—</span> }
                    </td>
                    <td>{{ f.categoria }}</td>
                    <td class="acciones-celda">
                      <div class="row-actions iconos">
                        <button type="button" class="icon-button" title="Ver detalle" aria-label="Ver detalle" (click)="detalleFalla = f">
                          <svg class="icon" aria-hidden="true"><use href="#i-eye"></use></svg>
                        </button>
                        @if (api.esAdmin()) {
                          <button type="button" class="icon-button" title="Editar" aria-label="Editar falla" (click)="editandoFalla = f">
                            <svg class="icon" aria-hidden="true"><use href="#i-pencil"></use></svg>
                          </button>
                          <button type="button" class="icon-button danger" title="Borrar" aria-label="Borrar falla" (click)="borrarFalla(f)">
                            <svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="7" class="muted">
                    {{ (m.fallas?.length ?? 0) ? 'Ninguna falla coincide con la búsqueda' : 'Esta máquina no tiene fallas registradas' }}
                  </td></tr>
                }
              </tbody>
            </table>
          </div>
          <app-paginador [total]="fallas().length" [pagina]="pagina()" [porPagina]="porPagina()"
                         (cambio)="pagina.set($event.pagina); porPagina.set($event.porPagina)" />
        }

        @if (tab === 'documentacion') {
          <div class="tab-panel">
            <h2>Planos y documentos PDF ({{ documentosEquipo().length }})</h2>
            <app-galeria [adjuntos]="documentosEquipo()" [soloDocumentos]="true" [maquinaId]="m.id" (cambio)="cargar()" />
          </div>
        }
      </section>
    } @else if (!error) {
      <p class="muted">Cargando máquina…</p>
    }
  `,
})
export class MaquinaDetallePage implements OnInit {
  protected readonly api = inject(Api);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly m = signal<Maquina | null>(null);
  error = '';
  editando = false;
  editandoFalla: Falla | null = null;
  detalleFalla: Falla | null = null;
  private aAbrir: number | null = null;
  tab: Pestana = 'registro';
  readonly q = signal('');
  readonly estado = signal('');
  readonly conAlarma = signal('');
  readonly pagina = signal(1);
  readonly porPagina = signal(POR_PAGINA[0]);

  readonly fecha = fechaCorta;
  readonly segmentos = [
    { valor: '', texto: 'Todas', clave: 'todas' },
    { valor: 'con', texto: 'Con solución', clave: 'con' },
    { valor: 'sin', texto: 'Sin solución', clave: 'sin' },
  ];

  estadoFila(f: Falla) {
    if (f.estado === 'Resuelta') return 'resuelta';
    return f.ultima_solucion ? 'intento' : 'pendiente';
  }

  readonly limiteFotos = LIMITES.adjunto.equipo;

  // Todo lo derivado se memoiza con computed(): se recalcula sólo cuando cambian la máquina
  // o los filtros, y la galería recibe siempre el mismo arreglo mientras nada cambie.
  readonly documentosEquipo = computed(() =>
    (this.m()?.adjuntos ?? []).filter((a) => a.falla_id === null && a.mime === 'application/pdf'),
  );
  readonly fotosEquipo = computed(() =>
    (this.m()?.adjuntos ?? []).filter((a) => !a.falla_id && a.mime.startsWith('image/')),
  );

  /** Fallas que pasan la búsqueda y el filtro de alarma (sin el filtro de solución). */
  private readonly filtradas = computed(() => {
    const q = this.q().trim().toLowerCase();
    const alarma = this.conAlarma();
    return (this.m()?.fallas ?? []).filter(
      (f) =>
        (!alarma || (alarma === 'con') === !!f.codigo_alarma) &&
        (!q || textoBusqueda(f).includes(q)),
    );
  });
  readonly conteo = computed<Record<string, number>>(() => {
    const base = this.filtradas();
    const con = base.filter((f) => f.estado === 'Resuelta').length;
    return { todas: base.length, con, sin: base.length - con };
  });
  readonly fallas = computed(() => {
    const estado = this.estado();
    return estado
      ? this.filtradas().filter((f) => (estado === 'con') === (f.estado === 'Resuelta'))
      : this.filtradas();
  });
  readonly fallasPagina = computed(() => paginar(this.fallas(), this.pagina(), this.porPagina()));

  ngOnInit() {
    this.route.paramMap.subscribe(() => {
      this.m.set(null);
      this.aAbrir = Number(this.route.snapshot.queryParamMap.get('falla')) || null;
      void this.cargar();
    });
  }

  async cargar() {
    try {
      const m = await this.api.get<Maquina>(`/maquinas/${this.route.snapshot.paramMap.get('id')}`);
      this.m.set(m);
      if (this.aAbrir) {
        this.irAPaginaDe(this.aAbrir);
        this.detalleFalla = m.fallas?.find((f) => f.id === this.aAbrir) ?? null;
        this.aAbrir = null;
      } else if (this.detalleFalla) {
        this.detalleFalla = m.fallas?.find((f) => f.id === this.detalleFalla!.id) ?? null;
      }
      this.error = '';
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo cargar la máquina');
    }
  }

  private irAPaginaDe(id: number) {
    const i = this.fallas().findIndex((f) => f.id === id);
    if (i >= 0) this.pagina.set(Math.floor(i / this.porPagina()) + 1);
  }


  async borrar(m: Maquina) {
    const que = m.codigo ? 'el código' : 'el nombre';
    const confirmacion = prompt(
      `Se borrará ${m.codigo || m.nombre} con sus ${m.total_fallas} fallas, soluciones y fotos.\n` +
        `Esta acción no se puede deshacer. Escribe ${que} de la máquina para confirmar:`,
    );
    if (!confirmacion) return;
    try {
      await this.api.delete(`/maquinas/${m.id}?confirmar=${encodeURIComponent(confirmacion)}`);
      await this.router.navigateByUrl('/maquinaria');
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo borrar la máquina');
    }
  }

  async borrarFalla(f: Falla) {
    if (!confirm(`¿Eliminar la falla ${f.codigo}, sus soluciones y fotos?`)) return;
    try {
      await this.api.delete(`/fallas/${f.id}`);
      await this.cargar();
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo eliminar la falla');
    }
  }
}
