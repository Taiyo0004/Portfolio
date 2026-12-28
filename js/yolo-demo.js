(() => {
  const IS_LOCAL =
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "localhost";

  const PREDICT_API = IS_LOCAL ? "http://127.0.0.1:8002" : "";

  async function detectImage(file, conf, iou) {
    const formData = new FormData();
    formData.append("file", file);

    const params = new URLSearchParams({
      conf: String(conf),
      iou: String(iou),
      include_image: "true",
    });

    const res = await fetch(`${PREDICT_API}/predict?${params.toString()}`, {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      let msg = `Detection failed (${res.status})`;
      try {
        const err = await res.json();
        if (err && err.detail) msg = err.detail;
      } catch (_) {
        // Ignore JSON parse error
      }
      throw new Error(msg);
    }

    return res.json();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const dropzone = document.getElementById("yolo-dropzone");
    const fileInput = document.getElementById("yolo-file");
    const confSlider = document.getElementById("yolo-conf");
    const confValue = document.getElementById("yolo-conf-val");
    const iouSlider = document.getElementById("yolo-iou");
    const iouValue = document.getElementById("yolo-iou-val");
    const runBtn = document.getElementById("yolo-run");
    const clearBtn = document.getElementById("yolo-clear");
    const statusEl = document.getElementById("yolo-status");
    const previewWrap = document.getElementById("yolo-preview-wrap");
    const origImg = document.getElementById("yolo-orig-img");
    const resultCol = document.getElementById("yolo-result-col");
    const resultImg = document.getElementById("yolo-result-img");
    const countsWrap = document.getElementById("yolo-counts");
    const detListWrap = document.getElementById("yolo-detections");
    const fileNameEl = document.getElementById("yolo-filename");

    // Camera modal elements
    const camOpenBtn = document.getElementById("yolo-cam-open");
    const camModal = document.getElementById("yolo-cam-modal");
    const camVideo = document.getElementById("yolo-cam-video");
    const camMsg = document.getElementById("yolo-cam-msg");
    const camSnapBtn = document.getElementById("yolo-cam-snap");
    const camFlipBtn = document.getElementById("yolo-cam-flip");
    const camCloseBtn = document.getElementById("yolo-cam-close");

    if (!dropzone || !fileInput || !runBtn) return;

    let selectedFile = null;
    let previewUrl = null;
    let isRunning = false;
    let camStream = null;
    let facingMode = "environment";

    function setStatus(text, kind = "info") {
      if (!statusEl) return;
      if (!text) {
        statusEl.hidden = true;
        statusEl.textContent = "";
        return;
      }
      statusEl.hidden = false;
      statusEl.className = `yolo-status yolo-status--${kind}`;
      statusEl.textContent = text;
    }

    function selectFile(file, autoRun = true) {
      if (!file || !file.type.startsWith("image/")) {
        setStatus("Please choose an image file (JPG, PNG, WebP).", "error");
        return;
      }
      selectedFile = file;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(file);

      origImg.src = previewUrl;
      previewWrap.hidden = false;
      resultCol.hidden = true;
      resultImg.removeAttribute("src");
      countsWrap.innerHTML = "";
      detListWrap.innerHTML = "";
      if (fileNameEl) fileNameEl.textContent = file.name;
      runBtn.disabled = false;
      if (clearBtn) clearBtn.hidden = false;
      setStatus("");

      if (autoRun) {
        handleRun();
      }
    }

    function resetDemo() {
      selectedFile = null;
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
      }
      fileInput.value = "";
      origImg.removeAttribute("src");
      resultImg.removeAttribute("src");
      previewWrap.hidden = true;
      resultCol.hidden = true;
      countsWrap.innerHTML = "";
      detListWrap.innerHTML = "";
      if (fileNameEl) fileNameEl.textContent = "";
      runBtn.disabled = true;
      if (clearBtn) clearBtn.hidden = true;
      setStatus("");
    }

    function renderResults(data, fallbackMs) {
      if (data.annotated_image) {
        resultImg.src = data.annotated_image;
        resultCol.hidden = false;
      }

      countsWrap.innerHTML = "";
      const counts = data.counts || {};
      const entries = Object.entries(counts);
      if (entries.length === 0) {
        const empty = document.createElement("span");
        empty.className = "yolo-count-pill yolo-count-pill--muted";
        empty.textContent = "No objects detected at this confidence threshold";
        countsWrap.appendChild(empty);
      } else {
        for (const [label, count] of entries) {
          const pill = document.createElement("span");
          pill.className = "yolo-count-pill";
          pill.textContent = `${label}: ${count}`;
          countsWrap.appendChild(pill);
        }
      }

      detListWrap.innerHTML = "";
      const dets = Array.isArray(data.detections) ? data.detections : [];
      if (dets.length > 0) {
        const table = document.createElement("table");
        table.className = "yolo-table";
        table.innerHTML = `
          <thead>
            <tr>
              <th>Class</th>
              <th>Confidence</th>
              <th>BBox [x1, y1, x2, y2]</th>
            </tr>
          </thead>
          <tbody></tbody>
        `;
        const tbody = table.querySelector("tbody");
        for (const d of dets) {
          const tr = document.createElement("tr");
          const tdLabel = document.createElement("td");
          tdLabel.textContent = d.label ?? String(d.class_id ?? "");
          const tdConf = document.createElement("td");
          tdConf.textContent =
            typeof d.confidence === "number"
              ? `${(d.confidence * 100).toFixed(1)}%`
              : "";
          const tdBox = document.createElement("td");
          tdBox.className = "yolo-bbox";
          tdBox.textContent = Array.isArray(d.bbox)
            ? `[${d.bbox.map((n) => Math.round(n)).join(", ")}]`
            : "";
          tr.append(tdLabel, tdConf, tdBox);
          tbody.appendChild(tr);
        }
        detListWrap.appendChild(table);
      }

      const ms =
        typeof data.inference_ms === "number"
          ? `${data.inference_ms.toFixed(1)} ms`
          : `${(fallbackMs / 1000).toFixed(2)}s`;
      const dims =
        data.width && data.height ? ` · ${data.width}×${data.height}` : "";
      setStatus(
        `Detected ${dets.length} object${dets.length === 1 ? "" : "s"} · ${ms}${dims}`,
        "ok"
      );
    }

    async function handleRun() {
      if (!selectedFile || isRunning) return;
      isRunning = true;
      runBtn.disabled = true;
      runBtn.textContent = "detecting...";
      setStatus("Running YOLO26s-P2CA inference...", "info");

      const t0 = performance.now();
      try {
        const conf = confSlider ? confSlider.value : "0.25";
        const iou = iouSlider ? iouSlider.value : "0.45";
        const data = await detectImage(selectedFile, conf, iou);
        renderResults(data, performance.now() - t0);
      } catch (err) {
        setStatus(
          err.message || "YOLO26s-P2CA detector is unavailable right now.",
          "error"
        );
      } finally {
        isRunning = false;
        runBtn.disabled = !selectedFile;
        runBtn.textContent = "run detection";
      }
    }

    dropzone.addEventListener("click", () => fileInput.click());
    dropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fileInput.click();
      }
    });

    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("is-dragover");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("is-dragover");
    });
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("is-dragover");
      const file = e.dataTransfer?.files?.[0];
      if (file) selectFile(file, true);
    });

    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (file) selectFile(file, true);
    });

    if (confSlider && confValue) {
      confSlider.addEventListener("input", () => {
        confValue.textContent = Number(confSlider.value).toFixed(2);
      });
    }
    if (iouSlider && iouValue) {
      iouSlider.addEventListener("input", () => {
        iouValue.textContent = Number(iouSlider.value).toFixed(2);
      });
    }

    runBtn.addEventListener("click", handleRun);
    if (clearBtn) clearBtn.addEventListener("click", resetDemo);

    // ---------- Camera photo capture modal ----------
    function stopCamera() {
      if (camStream) {
        camStream.getTracks().forEach((track) => track.stop());
        camStream = null;
      }
      if (camVideo) {
        camVideo.srcObject = null;
      }
      if (camSnapBtn) camSnapBtn.disabled = true;
    }

    function closeCamera() {
      stopCamera();
      if (camModal) camModal.hidden = true;
    }

    async function startCamera() {
      stopCamera();
      if (!camModal || !camVideo) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (camMsg) {
          camMsg.textContent =
            "Camera access isn't supported in this browser. You can still upload a photo from your gallery.";
          camMsg.hidden = false;
        }
        return;
      }

      if (camMsg) {
        camMsg.textContent = "Starting camera...";
        camMsg.hidden = false;
      }

      try {
        try {
          camStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode } },
            audio: false,
          });
        } catch (_) {
          camStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        camVideo.srcObject = camStream;
        await camVideo.play();
        if (camMsg) camMsg.hidden = true;
        if (camSnapBtn) camSnapBtn.disabled = false;
      } catch (err) {
        if (camMsg) {
          camMsg.textContent =
            err && err.name === "NotAllowedError"
              ? "Camera permission was denied. Allow camera access or upload from your gallery."
              : "Could not access camera. Make sure no other app is using it, or upload from your gallery.";
          camMsg.hidden = false;
        }
      }
    }

    function capturePhoto() {
      if (!camVideo || !camVideo.videoWidth || !camVideo.videoHeight) return;

      const canvas = document.createElement("canvas");
      canvas.width = camVideo.videoWidth;
      canvas.height = camVideo.videoHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(camVideo, 0, 0, canvas.width, canvas.height);

      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          const file = new File([blob], `camera-capture-${Date.now()}.jpg`, {
            type: "image/jpeg",
          });
          closeCamera();
          selectFile(file, true);
        },
        "image/jpeg",
        0.92
      );
    }

    if (camOpenBtn && camModal) {
      camOpenBtn.addEventListener("click", () => {
        camModal.hidden = false;
        startCamera();
      });
    }

    if (camCloseBtn) camCloseBtn.addEventListener("click", closeCamera);
    if (camSnapBtn) camSnapBtn.addEventListener("click", capturePhoto);

    if (camFlipBtn) {
      camFlipBtn.addEventListener("click", () => {
        facingMode = facingMode === "environment" ? "user" : "environment";
        startCamera();
      });
    }

    if (camModal) {
      camModal.addEventListener("click", (e) => {
        if (e.target === camModal) closeCamera();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && camModal && !camModal.hidden) {
        closeCamera();
      }
    });

    window.addEventListener("hashchange", closeCamera);
    window.addEventListener("pagehide", closeCamera);
  });
})();
