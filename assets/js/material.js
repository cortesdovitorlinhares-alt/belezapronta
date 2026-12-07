(function () {
  "use strict";
  var form = document.querySelector("#material-form");
  var status = document.querySelector("#material-status");
  var whatsapp = document.querySelector("#material-whatsapp");
  var limit = 4 * 1024 * 1024;
  var files = form.elements.fotos;
  var submit = form.querySelector("button");

  form.elements.pedido.value = (new URLSearchParams(location.search).get("pedido") || "").slice(0, 40);

  async function checkAvailability() {
    try {
      var response = await fetch(form.action, { cache: "no-store" });
      if (!response.ok || !(await response.json()).ready) throw new Error();
      form.hidden = false;
      status.textContent = "";
    } catch {
      status.textContent = "O envio pelo site está indisponível. Fale com a equipe pela página de contratação.";
    }
  }

  files.addEventListener("change", function () {
    var selected = Array.from(files.files);
    files.setCustomValidity(selected.length > 5 || selected.some(function (file) {
      return file.size > limit;
    }) ? "Selecione até cinco fotos de até 4 MB cada." : "");
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    submit.disabled = true;
    status.textContent = "Enviando seu material…";
    try {
      var response = await fetch(form.action, { method: "POST", body: new FormData(form) });
      var result = await response.json();
      if (!response.ok) throw new Error(result.error);
      form.reset();
      form.hidden = true;
      status.textContent = "Material recebido. Guarde o protocolo " + result.protocol + ".";
      if (result.whatsapp) {
        whatsapp.href = result.whatsapp;
        whatsapp.hidden = false;
      }
    } catch (error) {
      status.textContent = error.message && !/^(Unexpected|Failed)/.test(error.message)
        ? error.message : "O envio falhou. Seus dados continuam no formulário. Tente novamente.";
      submit.disabled = false;
    }
  });

  checkAvailability();
}());
