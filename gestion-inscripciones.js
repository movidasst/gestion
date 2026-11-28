/* Inscripciones: reutiliza las operaciones administrativas protegidas de Academia. */
(() => {
  'use strict';
  const q = id => document.getElementById(id);
  const model = { courses: [], course: null, selected: new Map(), results: [], loaded: false, busy: false, loading: false, generation: 0, searchId: 0, timer: null };
  const name = p => `${p.nombres || ''} ${p.apellidos || ''}`.trim() || 'Sin nombre';
  const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
  const pending = row => !['already', 'done', 'checking'].includes(row.status);
  function notice(message, error = false) {
    q('enrolNotice').hidden = !message;
    q('enrolNotice').textContent = message;
    q('enrolNotice').classList.toggle('error', error);
  }
  function renderCourses() {
    const term = fold(q('enrolCourseSearch').value);
    const courses = model.courses.filter(c => fold(`${c.fullname} ${c.shortname}`).includes(term));
    q('enrolCourseCount').textContent = courses.length;
    q('enrolCourseList').innerHTML = courses.map(c => `<button type="button" class="enrol-course" data-enrol-course="${Number(c.id)}" aria-pressed="${Number(model.course?.id) === Number(c.id)}"><b>${safe(c.fullname)}</b><small>${safe(c.shortname)}${c.visible === false ? ' · Oculto en Moodle' : ''}</small></button>`).join('') || '<p class="enrol-help">No hay cursos que coincidan.</p>';
    q('enrolCourseList').querySelectorAll('[data-enrol-course]').forEach(button => button.addEventListener('click', () => chooseCourse(Number(button.dataset.enrolCourse))));
  }
  function renderResults() {
    q('enrolMemberResults').innerHTML = model.results.map(p => `<div class="enrol-person"><div><b>${safe(name(p))}</b><p>${safe(p.documento || p.cedula || 'Sin documento')} · ${safe(p.correo || 'Sin correo')}</p></div><button class="btn btn-secondary" type="button" data-enrol-add="${Number(p.id)}" ${model.selected.has(Number(p.id)) ? 'disabled' : ''}>${model.selected.has(Number(p.id)) ? 'Seleccionado' : 'Seleccionar'}</button></div>`).join('');
    q('enrolMemberResults').querySelectorAll('[data-enrol-add]').forEach(button => button.addEventListener('click', () => addMember(Number(button.dataset.enrolAdd))));
  }
  function renderSelected() {
    const rows = [...model.selected.values()], count = rows.filter(pending).length;
    q('enrolSelectedCount').textContent = `Seleccionados (${rows.length})`;
    q('enrolClear').disabled = !rows.length || model.busy;
    q('enrolSelectedList').innerHTML = rows.map(row => `<div class="enrol-person"><div><b>${safe(name(row.member))}</b><p>${safe(row.member.documento || row.member.cedula || 'Sin documento')} · ${safe(row.member.correo || 'Sin correo')}</p><span class="enrol-state ${row.status === 'error' ? 'error' : ''}">${safe(row.message)}</span></div><button class="btn btn-secondary" type="button" data-enrol-remove="${Number(row.member.id)}" aria-label="Quitar a ${safe(name(row.member))}">Quitar</button></div>`).join('') || '<p class="enrol-help">Todavía no has seleccionado participantes.</p>';
    q('enrolSelectedList').querySelectorAll('[data-enrol-remove]').forEach(button => button.addEventListener('click', () => {
      if (model.busy) return;
      model.selected.delete(Number(button.dataset.enrolRemove)); renderSelected(); renderResults();
    }));
    q('enrolReadyCount').textContent = `${count} pendiente${count === 1 ? '' : 's'} de matrícula`;
    q('enrolSubmit').disabled = model.busy || !model.course || !count || rows.some(row => row.status === 'checking');
  }
  const enrolled = (courses, courseId) => (courses || []).some(c => Number(c.id) === Number(courseId));
  async function inspect(row, courseId, generation) {
    try {
      const result = await academyApi('member_history', { integrante_id: row.member.id });
      if (generation !== model.generation || model.selected.get(Number(row.member.id)) !== row) return;
      row.member = result.member;
      row.status = enrolled(result.courses, courseId) ? 'already' : 'ready';
      row.message = row.status === 'already' ? 'Ya matriculado en este curso' : Number(row.member.moodle_user_id) > 0 ? 'Listo para matricular' : 'Se creará o vinculará su cuenta al matricular';
    } catch (error) {
      if (generation !== model.generation || model.selected.get(Number(row.member.id)) !== row) return;
      row.status = 'error'; row.message = `No se pudo verificar: ${error.message}`;
    }
    renderSelected();
  }
  function addMember(id) {
    if (!model.course || model.busy || model.selected.has(id)) return;
    const member = model.results.find(p => Number(p.id) === id);
    if (!member) return;
    const row = { member, status: 'checking', message: 'Verificando matrícula…' };
    model.selected.set(id, row); renderSelected(); renderResults();
    void inspect(row, model.course.id, model.generation);
  }
  function chooseCourse(id) {
    if (model.busy || Number(model.course?.id) === id) return;
    model.generation++;
    model.course = model.courses.find(c => Number(c.id) === id);
    q('enrolChosenCourse').textContent = model.course.fullname;
    q('enrolMemberSearch').disabled = false; q('enrolSearchBtn').disabled = false;
    notice(''); renderCourses();
    for (const row of model.selected.values()) { row.status = 'checking'; row.message = 'Verificando matrícula…'; }
    renderSelected();
    // Sequential reads avoid flooding Moodle when a selection moves to another course.
    const generation = model.generation;
    void (async () => { for (const row of model.selected.values()) { if (generation !== model.generation) break; await inspect(row, id, generation); } })();
    q('enrolMemberSearch').focus();
  }
  async function searchMembers() {
    if (model.busy || !model.course) return;
    clearTimeout(model.timer);
    const term = q('enrolMemberSearch').value.trim(), request = ++model.searchId;
    model.results = []; renderResults();
    if (term.length < 2) { q('enrolSearchStatus').textContent = 'Escribe al menos 2 caracteres. Tu selección se conserva.'; return; }
    q('enrolSearchStatus').textContent = 'Buscando participantes…';
    try {
      const mode = /^[\p{L}\s'-]+$/u.test(term) ? 'nombre' : 'general';
      const rows = await queryConsultRows(mode, term);
      if (request !== model.searchId) return;
      model.results = [...new Map(rows.map(p => [Number(p.id), p])).values()].sort((a, b) => name(a).localeCompare(name(b), 'es'));
      renderResults();
      q('enrolSearchStatus').textContent = model.results.length ? `${model.results.length} coincidencias. Selecciona las personas que deseas inscribir.${model.results.length >= 100 ? ' Afina la búsqueda si falta alguien.' : ''}` : 'No se encontraron integrantes con ese dato.';
    } catch (error) {
      if (request === model.searchId) q('enrolSearchStatus').textContent = `No se pudo buscar: ${error.message}`;
    }
  }
  async function loadCourses() {
    if (model.loading || model.busy) return;
    const generation = model.generation;
    model.loading = true; q('enrolReload').disabled = true;
    notice('Cargando cursos…');
    try {
      const result = await academyApi('courses');
      if (generation !== model.generation) return;
      model.courses = (result.courses || []).sort((a, b) => a.fullname.localeCompare(b.fullname, 'es'));
      model.loaded = true;
      if (model.course) {
        model.course = model.courses.find(c => Number(c.id) === Number(model.course.id)) || null;
        q('enrolChosenCourse').textContent = model.course?.fullname || 'Selecciona un curso para comenzar.';
        q('enrolMemberSearch').disabled = !model.course; q('enrolSearchBtn').disabled = !model.course;
      }
      renderCourses(); renderSelected(); notice(model.courses.length ? '' : 'No hay cursos disponibles.');
    } catch (error) { if (generation === model.generation) notice(`No se pudieron cargar los cursos: ${error.message}. Usa “Actualizar cursos” para reintentar.`, true); }
    finally { model.loading = false; q('enrolReload').disabled = false; }
  }
  async function submit() {
    const rows = [...model.selected.values()].filter(pending), course = model.course;
    if (model.busy || !course || !rows.length || [...model.selected.values()].some(row => row.status === 'checking')) return;
    const names = rows.slice(0, 5).map(row => name(row.member)).join('\n');
    if (!confirm(`Matricular a ${rows.length} participante${rows.length === 1 ? '' : 's'} en “${course.fullname}”.\n\n${names}${rows.length > 5 ? '\n…' : ''}\n\nSi falta una cuenta de Moodle, se intentará crear o vincular. Los ya matriculados se omiten. ¿Continuar?`)) return;
    model.busy = true; ++model.searchId; clearTimeout(model.timer);
    const generation = model.generation;
    q('enrolControls').disabled = true; q('enrolReload').disabled = true; renderSelected();
    let done = 0, skipped = 0, failed = 0;
    try {
      for (const [index, row] of rows.entries()) {
        if (generation !== model.generation) break;
        notice(`Procesando ${index + 1} de ${rows.length}: ${name(row.member)}`);
        row.message = 'Comprobando e inscribiendo…'; renderSelected();
        try {
          let current = await academyApi('member_history', { integrante_id: row.member.id });
          if (generation !== model.generation) break;
          if (!enrolled(current.courses, course.id)) {
            if (!Number(current.member?.moodle_user_id)) {
              await academyApi('ensure_user', { integrante_id: row.member.id });
              if (generation !== model.generation) break;
              current = await academyApi('member_history', { integrante_id: row.member.id });
            }
            if (generation !== model.generation) break;
            if (!Number(current.member?.moodle_user_id)) throw new Error('La cuenta requiere revisión en Academia antes de matricular.');
            if (!enrolled(current.courses, course.id)) {
              const result = await academyApi('enroll', { integrante_id: row.member.id, course_id: course.id });
              if (!enrolled(result.courses, course.id)) throw new Error('Moodle no confirmó la matrícula. Revisa la ficha antes de reintentar.');
              row.status = 'done'; row.message = 'Matriculado correctamente'; done++;
            } else { row.status = 'already'; row.message = 'Ya matriculado en este curso'; skipped++; }
          } else { row.status = 'already'; row.message = 'Ya matriculado en este curso'; skipped++; }
          row.member = current.member;
        } catch (error) { row.status = 'error'; row.message = `Pendiente: ${error.message}`; failed++; }
        if (generation !== model.generation) break;
        renderSelected();
      }
      if (generation === model.generation) {
        notice(`${done} matriculado${done === 1 ? '' : 's'} · ${skipped} ya inscrito${skipped === 1 ? '' : 's'} · ${failed} pendiente${failed === 1 ? '' : 's'}${failed ? '. Puedes reintentar los pendientes; se volverá a verificar cada matrícula.' : '.'}`, failed > 0);
        state.academy.loaded = false;
      }
    } finally {
      model.busy = false; q('enrolControls').disabled = false; q('enrolReload').disabled = false;
      renderSelected(); renderResults();
    }
  }
  q('enrolCourseSearch').addEventListener('input', renderCourses);
  q('enrolReload').addEventListener('click', loadCourses);
  q('enrolSearchBtn').addEventListener('click', searchMembers);
  q('enrolMemberSearch').addEventListener('input', () => {
    ++model.searchId; clearTimeout(model.timer); model.results = []; renderResults();
    model.timer = setTimeout(searchMembers, 350);
  });
  q('enrolMemberSearch').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); void searchMembers(); } });
  q('enrolClear').addEventListener('click', () => { if (model.busy) return; model.selected.clear(); notice(''); renderSelected(); renderResults(); });
  q('enrolSubmit').addEventListener('click', submit);
  sb.auth.onAuthStateChange(event => {
    if (event !== 'SIGNED_OUT') return;
    model.generation++; model.searchId++; clearTimeout(model.timer);
    model.courses = []; model.course = null; model.selected.clear(); model.results = []; model.loaded = false;
    q('enrolCourseSearch').value = ''; q('enrolMemberSearch').value = '';
    q('enrolMemberSearch').disabled = true; q('enrolSearchBtn').disabled = true;
    q('enrolChosenCourse').textContent = 'Selecciona un curso para comenzar.';
    q('enrolSearchStatus').textContent = 'Puedes seleccionar personas de distintas búsquedas.';
    notice(''); renderCourses(); renderSelected(); renderResults();
  });
  window.gestionInscripciones = { open: () => { if (!model.loaded) void loadCourses(); } };
})();
