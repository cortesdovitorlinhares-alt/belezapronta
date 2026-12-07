/*
 * BelezaPronta — formulário de agendamento das páginas de demonstração.
 *
 * Configuração via atributos no <form data-booking>:
 *   data-business   nome do negócio (vai na mensagem)
 *   data-hours      horários de segunda a sexta, separados por vírgula
 *   data-hours-sat  horários de sábado (vazio = fechado)
 *   data-closed     dias fechados (0 = domingo ... 6 = sábado), separados por vírgula
 *
 * Nada é enviado a servidores: a mensagem é montada no navegador e entregue
 * ao WhatsApp (ou, em modo demonstração, exibida num modal).
 */
(function () {
  "use strict";

  // Também usado pelos sites das clientes (prévia e /s/<nome>): eles chamam
  // window.BelezaAgenda.iniciar(form) depois de montar o formulário, com
  // data-agenda-whatsapp (número da profissional) e data-modo="previa" quando é prévia.
  function iniciar(form) {
  if (!form || form.__agenda) return;
  form.__agenda = true;

  var WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

  var fields = {
    name: form.querySelector("[name=nome]"),
    service: form.querySelector("[name=servico]"),
    pro: form.querySelector("[name=profissional]"),
    date: form.querySelector("[name=data]"),
    time: form.querySelector("[name=horario]"),
    notes: form.querySelector("[name=observacao]")
  };

  var business = form.getAttribute("data-business") || "";
  var closed = (form.getAttribute("data-closed") || "").split(",").filter(Boolean).map(Number);
  var hoursWeek = splitList(form.getAttribute("data-hours"));
  var hoursSat = splitList(form.getAttribute("data-hours-sat"));

  function splitList(value) {
    return (value || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function toISO(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }

  function parseISO(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.getMonth() === Number(m[2]) - 1 ? d : null;
  }

  function today() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }

  // Data mínima = hoje; máxima = 60 dias à frente
  var max = today(); max.setDate(max.getDate() + 60);
  fields.date.min = toISO(today());
  fields.date.max = toISO(max);

  var nextDateHint = document.createElement("p");
  nextDateHint.className = "d-hint";
  nextDateHint.id = fields.date.id + "-proxima-data";
  nextDateHint.setAttribute("aria-live", "polite");
  nextDateHint.hidden = true;
  fields.date.parentNode.appendChild(nextDateHint);
  fields.date.setAttribute("aria-describedby",
    ((fields.date.getAttribute("aria-describedby") || "") + " " + nextDateHint.id).trim());

  function availableTimes(d, now) {
    if (!d || closed.indexOf(d.getDay()) !== -1) return [];
    var list = d.getDay() === 6 ? hoursSat : hoursWeek;
    if (toISO(d) !== toISO(now)) return list;
    var mins = now.getHours() * 60 + now.getMinutes();
    var FIM = { "Manhã": 12 * 60, "Tarde": 18 * 60, "Noite": 22 * 60 };
    return list.filter(function (h) {
      if (FIM[h]) return FIM[h] > mins;
      var periodo = /^(\d{2}):(\d{2})–(\d{2}):(\d{2})$/.exec(h);
      if (periodo) return Number(periodo[3]) * 60 + Number(periodo[4]) > mins;
      var p = h.split(":");
      return Number(p[0]) * 60 + Number(p[1]) > mins;
    });
  }

  function showNextDate(d, list, now) {
    nextDateHint.hidden = true;
    nextDateHint.textContent = "";
    if (!d || list.length || d < today() || d > max) return;
    var next = new Date(d.getTime());
    next.setDate(next.getDate() + 1);
    while (next <= max && !availableTimes(next, now).length) next.setDate(next.getDate() + 1);
    var reason = closed.indexOf(d.getDay()) !== -1
      ? "Não há atendimento neste dia."
      : (toISO(d) === toISO(now) ? "Não há mais opções para hoje." : "Não há opções para esta data.");
    if (next <= max) {
      reason += " Próxima data para solicitar atendimento: " +
        WEEKDAYS[next.getDay()] + ", " + pad(next.getDate()) + "/" + pad(next.getMonth() + 1) + ".";
    } else {
      reason += " Não há outra data com opções no período de agendamento.";
    }
    nextDateHint.textContent = reason;
    nextDateHint.hidden = false;
  }

  function fillTimes() {
    var d = parseISO(fields.date.value);
    var now = new Date();
    var list = availableTimes(d, now);
    showNextDate(d, list, now);
    var previous = fields.time.value;
    fields.time.textContent = "";
    var placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = d ? (list.length ? "Escolha um horário" : "Sem horários neste dia") : "Escolha a data primeiro";
    fields.time.appendChild(placeholder);
    list.forEach(function (h) {
      var opt = document.createElement("option");
      opt.value = h;
      opt.textContent = h;
      fields.time.appendChild(opt);
    });
    fields.time.disabled = list.length === 0;
    if (list.indexOf(previous) !== -1) fields.time.value = previous;
  }

  function setError(field, message) {
    if (!field) return;
    var err = document.getElementById(field.id + "-erro");
    field.setAttribute("aria-invalid", message ? "true" : "false");
    if (err) err.textContent = message || "";
  }

  function validate() {
    var firstInvalid = null;
    var check = function (field, message) {
      setError(field, message);
      if (message && !firstInvalid) firstInvalid = field;
    };

    var name = fields.name.value.trim();
    check(fields.name, name.length < 2 ? "Informe seu nome." : "");
    check(fields.service, fields.service.value ? "" : "Escolha um serviço.");
    if (fields.pro) check(fields.pro, fields.pro.value ? "" : "Escolha uma profissional ou \"Sem preferência\".");

    var d = parseISO(fields.date.value);
    var dateMsg = "";
    if (!d) dateMsg = "Escolha uma data.";
    else if (d < today()) dateMsg = "Escolha uma data a partir de hoje.";
    else if (d > max) dateMsg = "Agendamentos com até 60 dias de antecedência.";
    else if (closed.indexOf(d.getDay()) !== -1) dateMsg = "Não atendemos neste dia da semana (" + WEEKDAYS[d.getDay()] + ").";
    // Ex.: hoje depois do último horário, ou sábado sem horários configurados.
    // O campo de horário fica desabilitado nesses casos, então o erro vai na data.
    else if (fields.time.disabled) dateMsg = "Não há horários disponíveis neste dia. Escolha outra data.";
    check(fields.date, dateMsg);

    check(fields.time, !dateMsg && !fields.time.value ? "Escolha um horário." : "");

    return firstInvalid;
  }

  function buildMessage() {
    var d = parseISO(fields.date.value);
    var lines = [
      "Olá" + (business ? ", " + business : "") + "! Gostaria de agendar um horário:",
      "",
      "• Serviço: " + fields.service.value
    ];
    if (fields.pro) lines.push("• Profissional: " + fields.pro.value);
    lines.push("• Data: " + WEEKDAYS[d.getDay()] + ", " + pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear());
    lines.push("• Horário: " + fields.time.value);
    lines.push("• Nome: " + fields.name.value.trim());
    var notes = fields.notes ? fields.notes.value.trim() : "";
    if (notes) lines.push("• Observação: " + notes);
    lines.push("", "Aguardo a confirmação. Obrigada!");
    return lines.join("\n");
  }

  fields.date.addEventListener("change", function () {
    fillTimes();
    if (fields.date.getAttribute("aria-invalid") === "true") validate();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    fillTimes(); // Reconfere se o horário passou enquanto a página estava aberta.
    var invalid = validate();
    if (invalid) { invalid.focus(); return; }
    var numero = form.getAttribute("data-agenda-whatsapp");
    if (numero) {
      var aviso = form.querySelector("[data-agenda-aviso]");
      if (form.getAttribute("data-modo") === "previa") {
        if (aviso) aviso.textContent = "Na página publicada, isto abre o WhatsApp da profissional com a mensagem: " + buildMessage();
        return;
      }
      window.open("https://wa.me/55" + numero + "?text=" + encodeURIComponent(buildMessage()), "_blank", "noopener");
      return;
    }
    window.BelezaWhatsApp.open(buildMessage(), form.querySelector("[type=submit]"));
  });

  // O cartão e o botão Agendar selecionam o mesmo serviço.
  document.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("[data-book]") : null;
    if (!btn && e.target.closest && !e.target.closest("a, button, input, select, textarea, label")) {
      var card = e.target.closest(".d-service");
      btn = card && card.querySelector("[data-book]");
    }
    if (!btn) return;
    e.preventDefault();
    fields.service.value = btn.getAttribute("data-book");
    setError(fields.service, "");
    form.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    fields.name.focus({ preventScroll: true });
  });

  fillTimes();
  }

  window.BelezaAgenda = { iniciar: iniciar };
  var demo = document.querySelector("form[data-booking]:not([data-manual])");
  if (demo) iniciar(demo);
})();
