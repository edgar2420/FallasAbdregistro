import { Component, OnInit, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../api';
import { Falla, Maquina, Solucion } from '../modelos';
import { aInputFecha } from '../util';
import { LIMITES } from '../limites';

function ahoraLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function hoyLocal() {
  return ahoraLocal().slice(0, 10);
}

@Component({
  selector: 'app-falla-form',
  imports: [FormsModule],
  styles: [`
    .bloques-falla {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      align-items: start;
      gap: 14px;
    }

    .bloque-falla, .entrada-falla {
      display: grid;
      gap: 10px;
      padding: 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
    }

    .bloque-falla { background: var(--surface-2); }
    .bloque-falla h3 { margin: 0; font-size: 1rem; }
    .entrada-falla { background: var(--surface); }
    .entrada-falla textarea { min-height: 64px; }
    .entrada-falla.borrada { opacity: 0.55; }
    .entrada-falla.borrada textarea { text-decoration: line-through; }
    .aviso-borrado { color: var(--danger, #b91c1c); font-size: 12px; }

    .cabecera-entrada, .entrada-falla .estado-solucion {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .cabecera-entrada { justify-content: space-between; }
    .cabecera-entrada label { margin: 0; }

    .estado-solucion input[type='checkbox'] {
      width: 16px;
      height: 16px;
      margin: 0;
      accent-color: var(--accent);
    }

    .agregar-entrada, .quitar-entrada {
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--surface);
      color: inherit;
      cursor: pointer;
    }

    .agregar-entrada { padding: 8px 12px; font: inherit; text-align: left; }
    .agregar-entrada span { margin-right: 4px; color: var(--accent); font-weight: 700; }
    .quitar-entrada { width: 28px; height: 28px; font-size: 18px; line-height: 1; }
    .agregar-entrada:hover, .quitar-entrada:hover { border-color: var(--accent); }

    @media (max-width: 640px) {
      .bloques-falla { grid-template-columns: 1fr; }
    }
  `],
  template: `
    <form class="modal-form" (submit)="$event.preventDefault(); guardar()">
      @if (error) {
        <p class="form-error" role="alert">{{ error }}</p>
      }

      @if (!maquinaId()) {
        <div class="crud-grid tres">
          <label class="dos">Máquina *
            <select name="maquina" required [(ngModel)]="d.maquina_id">
              <option [ngValue]="null">Selecciona una máquina</option>
              @for (m of maquinas; track m.id) {
                <option [ngValue]="m.id">{{ m.nombre }}</option>
              }
            </select>
          </label>
        </div>
      }

      <div class="tipo-alarma" role="radiogroup" aria-label="Tipo de falla">
        <label class="tipo-alarma-opcion" [class.activa]="conAlarma">
          <input type="radio" name="tipo_alarma" [value]="true" [(ngModel)]="conAlarma">
          <strong>Código de alarma</strong>
        </label>
        <label class="tipo-alarma-opcion" [class.activa]="!conAlarma">
          <input type="radio" name="tipo_alarma" [value]="false" [(ngModel)]="conAlarma">
          <strong>Sin código de alarma</strong>
        </label>
      </div>

      <div class="crud-grid tres">
        @if (conAlarma) {
          <label>Código de alarma *
            <input name="codigo_alarma" [maxlength]="L.falla.codigo_alarma" required
                   placeholder="Ej.: 3205 o N.A." [(ngModel)]="d.codigo_alarma">
          </label>
          <label class="dos">Descripción de la falla *
            <input name="titulo" [maxlength]="L.falla.titulo" required placeholder="Describa la falla observada…" [(ngModel)]="d.titulo">
          </label>
        } @else {
          <label class="wide">Descripción de la falla *
            <input name="titulo" [maxlength]="L.falla.titulo" required placeholder="Describa la falla operativa observada…" [(ngModel)]="d.titulo">
          </label>
        }
      </div>

      <div class="bloques-falla">
        <section class="bloque-falla" aria-labelledby="titulo-causas">
          <h3 id="titulo-causas">Causas probables</h3>
          @for (causa of causas; track causa; let i = $index) {
            <div class="entrada-falla">
              <div class="cabecera-entrada">
                <label [for]="'causa_' + i">Causa {{ i + 1 }}</label>
                @if (causas.length > 1) {
                  <button type="button" class="quitar-entrada" [attr.aria-label]="'Quitar causa ' + (i + 1)"
                          (click)="causas.splice(i, 1)">×</button>
                }
              </div>
              <input [id]="'causa_' + i" [name]="'causa_' + i" [maxlength]="L.falla.causa_raiz"
                     placeholder="Ej. Sensor sucio" [(ngModel)]="causa.texto">
            </div>
          }
          <button type="button" class="agregar-entrada" (click)="causas.push({ texto: '' })">
            <span aria-hidden="true">+</span> Añadir otra causa
          </button>
        </section>

        <section class="bloque-falla" aria-labelledby="titulo-soluciones">
          @if (falla()) {
            <h3 id="titulo-registradas">Soluciones registradas</h3>
            @for (s of registradas; track s.id; let i = $index) {
              <div class="entrada-falla" [class.borrada]="s.borrar">
                <div class="cabecera-entrada">
                  <label [for]="'registrada_' + i">Solución registrada {{ i + 1 }}</label>
                  <button type="button" class="quitar-entrada"
                          [attr.aria-label]="(s.borrar ? 'Conservar' : 'Borrar') + ' la solución registrada ' + (i + 1)"
                          [title]="s.borrar ? 'Conservar esta solución' : 'Borrar esta solución al guardar'"
                          (click)="s.borrar = !s.borrar">{{ s.borrar ? '↺' : '×' }}</button>
                </div>
                <textarea [id]="'registrada_' + i" [name]="'registrada_' + i" [maxlength]="L.solucion.descripcion"
                          [disabled]="s.borrar" [(ngModel)]="s.descripcion"></textarea>
                <label class="estado-solucion">
                  <input type="checkbox" [name]="'registrada_efectiva_' + i" [disabled]="s.borrar" [(ngModel)]="s.efectiva">
                  Efectiva
                </label>
                @if (s.borrar) {
                  <small class="aviso-borrado">Se borrará al guardar. Pulsa ↺ para conservarla.</small>
                }
              </div>
            } @empty {
              <p class="muted">Todavía no tiene soluciones registradas.</p>
            }
          }
          <h3 id="titulo-soluciones">{{ falla() ? 'Nuevas soluciones' : 'Soluciones aplicadas' }}</h3>
          @for (solucion of soluciones; track solucion; let i = $index) {
            <div class="entrada-falla">
              <div class="cabecera-entrada">
                <label [for]="'solucion_' + i">Solución {{ i + 1 }}</label>
                @if (soluciones.length > 1) {
                  <button type="button" class="quitar-entrada" [attr.aria-label]="'Quitar solución ' + (i + 1)"
                          (click)="soluciones.splice(i, 1)">×</button>
                }
              </div>
              <textarea [id]="'solucion_' + i" [name]="'solucion_' + i" [maxlength]="L.solucion.descripcion"
                        placeholder="Describe la acción realizada" [(ngModel)]="solucion.descripcion"></textarea>
              <label class="estado-solucion">
                <input type="checkbox" [name]="'efectiva_' + i" [(ngModel)]="solucion.efectiva">
                Efectiva
              </label>
            </div>
          }
          <button type="button" class="agregar-entrada" (click)="soluciones.push({ descripcion: '', efectiva: true })">
            <span aria-hidden="true">+</span> Añadir otra solución
          </button>
        </section>
      </div>

      <div class="crud-grid tres">
        <label>Fecha *
          <input name="fecha" type="date" required [(ngModel)]="d.fecha">
        </label>
        <label class="dos">Categoría
          <select name="categoria" [(ngModel)]="d.categoria">
            @if (!categorias.includes(d.categoria)) {
              <option [value]="d.categoria">{{ d.categoria }}</option>
            }
            @for (categoria of categorias; track categoria) {
              <option [value]="categoria">{{ categoria }}</option>
            }
          </select>
        </label>
      </div>

      @if (falla()) {
        <div class="crud-grid tres">
          <label>N.º de falla
            <input name="codigo" [maxlength]="L.falla.codigo" [(ngModel)]="d.codigo">
          </label>
        </div>
      }

      <div class="form-actions">
        <button class="ghost" type="button" (click)="cancelar.emit()">Cancelar</button>
        <button class="primary" type="submit" [disabled]="guardando">
          {{ guardando ? 'Guardando…' : (falla() ? 'Guardar cambios' : 'Registrar falla') }}
        </button>
      </div>
    </form>
  `,
})
export class FallaForm implements OnInit {
  private api = inject(Api);
  readonly falla = input<Falla | null>(null);
  readonly maquinaId = input<number | null>(null);
  readonly guardado = output<Falla>();
  readonly cancelar = output<void>();

  readonly L = LIMITES;
  categorias: string[] = [];
  maquinas: Maquina[] = [];
  error = '';
  guardando = false;
  conAlarma = false;
  d = {
    maquina_id: null as number | null,
    codigo: '',
    titulo: '',
    categoria: 'Mecánica',
    responsable: '',
    fecha: hoyLocal(),
    fecha_deteccion: ahoraLocal(),
    codigo_alarma: '',
  };
  causas = [{ texto: '' }];
  soluciones = [{ descripcion: '', efectiva: true }];
  /** Soluciones ya guardadas (sólo al editar): se corrigen o se marcan para borrar. */
  registradas: { id: number; descripcion: string; efectiva: boolean; borrar: boolean; antes: Solucion }[] = [];

  async ngOnInit() {
    const f = this.falla();
    if (f) {
      const fechaCompleta = aInputFecha(f.fecha_deteccion) || ahoraLocal();
      this.d = {
        maquina_id: f.maquina_id,
        codigo: f.codigo,
        titulo: f.titulo,
        categoria: f.categoria,
        responsable: f.responsable ?? '',
        fecha: fechaCompleta.slice(0, 10),
        fecha_deteccion: fechaCompleta,
        codigo_alarma: f.codigo_alarma ?? '',
      };
      this.conAlarma = !!f.codigo_alarma;
      this.causas = (f.causa_raiz ?? '').split(/\r?\n/).map((texto) => ({ texto }));
    } else {
      this.d.maquina_id = this.maquinaId();
      this.d.responsable = this.api.usuario()?.nombre ?? '';
    }
    try {
      const [catalogos, maquinas, registradas] = await Promise.all([
        this.api.catalogos(),
        this.maquinaId() ? [] : this.api.get<Maquina[]>('/maquinas?resumen=1'),
        f ? this.api.get<Solucion[]>(`/fallas/${f.id}/soluciones`) : [],
      ]);
      this.categorias = catalogos.categorias;
      this.maquinas = maquinas;
      this.registradas = registradas.map((s) => ({
        id: s.id, descripcion: s.descripcion, efectiva: !!s.efectiva, borrar: false, antes: s,
      }));
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudieron cargar las opciones de registro');
    }
  }

  async guardar() {
    const f = this.falla();
    if (!this.d.maquina_id || !this.d.titulo.trim()) {
      this.error = 'Selecciona la máquina y describe la falla';
      return;
    }
    if (this.conAlarma && !this.d.codigo_alarma.trim()) {
      this.error = 'Escribe el código de alarma o cambia a «Sin código de alarma»';
      return;
    }
    const soluciones = this.soluciones.filter((s) => s.descripcion.trim())
      .map((s) => ({ ...s, tecnico: this.api.usuario()?.nombre }));
    if (!f && !soluciones.length) {
      this.error = 'Describe la solución aplicada';
      return;
    }
    if (this.registradas.some((s) => !s.borrar && !s.descripcion.trim())) {
      this.error = 'Una solución registrada quedó vacía: escribe su texto o márcala para borrar (×)';
      return;
    }
    this.error = '';
    this.guardando = true;
    try {
      const hora = this.d.fecha_deteccion.slice(11) || '00:00';
      const datos = {
        ...this.d,
        causa_raiz: this.causas.map((c) => c.texto.trim()).filter(Boolean).join('\n'),
        soluciones,
        fecha_deteccion: `${this.d.fecha}T${hora}`,
        codigo_alarma: this.conAlarma ? this.d.codigo_alarma.trim() : '',
      };
      if (f) await this.guardarRegistradas();
      const r = f
        ? await this.api.put<Falla>(`/fallas/${f.id}`, datos)
        : await this.api.post<Falla>('/fallas', datos);
      this.guardado.emit(r);
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo guardar la falla');
    } finally {
      this.guardando = false;
    }
  }

  /** Aplica las correcciones y borrados de soluciones ya registradas. */
  private async guardarRegistradas() {
    // Cada paso se refleja en la lista al terminar: si algo falla a medias, reintentar no repite lo hecho.
    for (const s of [...this.registradas]) {
      if (s.borrar) {
        await this.api.delete(`/soluciones/${s.id}`);
        this.registradas = this.registradas.filter((x) => x !== s);
      } else if (s.descripcion.trim() !== s.antes.descripcion || s.efectiva !== !!s.antes.efectiva) {
        await this.api.put(`/soluciones/${s.id}`, { descripcion: s.descripcion.trim(), efectiva: s.efectiva });
        s.antes = { ...s.antes, descripcion: s.descripcion.trim(), efectiva: s.efectiva ? 1 : 0 };
      }
    }
  }
}
