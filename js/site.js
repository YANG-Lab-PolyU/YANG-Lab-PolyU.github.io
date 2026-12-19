/* Zero-dependency UI interactions for YANG Lab@PolyU */
(function () {
  "use strict";

  var prefersReducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /* 1. Responsive mobile navbar toggle */
  var navBtn = document.getElementById("nav-toggle-btn");
  var navCollapse = document.getElementById("navbar-collapse-1");
  if (navBtn && navCollapse) {
    navBtn.addEventListener("click", function () {
      var isOpen = navCollapse.classList.toggle("in");
      navBtn.classList.toggle("collapsed", !isOpen);
      navBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    });
  }

  /* 2. Swipeable Showcase Carousels (Home & Team Group Photos) */
  var carouselsByGroup = {};
  var carouselEls = document.querySelectorAll(".lab-carousel");

  function initCarousel(carousel) {
    var groupName = carousel.getAttribute("data-carousel-group") || carousel.id || "default";
    var track = carousel.querySelector(".lab-carousel-track");
    var slides = carousel.querySelectorAll(".lab-slide");
    var dots = carousel.querySelectorAll(".carousel-dot");
    var prevBtn = carousel.querySelector(".carousel-prev");
    var nextBtn = carousel.querySelector(".carousel-next");
    var current = 0;
    var timer = null;
    var pausedByLightbox = false;
    var suppressClickUntil = 0;

    function updateTrackPosition(offsetPx) {
      if (!track) return;
      if (offsetPx) {
        track.style.transform =
          "translate3d(calc(" + (-current * 100) + "% + " + offsetPx.toFixed(1) + "px), 0, 0)";
      } else {
        track.style.transform = "translate3d(" + (-current * 100) + "%, 0, 0)";
      }
    }

    function showSlide(index, skipTransition) {
      if (!slides.length) return;
      current = (index + slides.length) % slides.length;
      if (track && skipTransition) {
        track.classList.add("is-dragging");
      }
      updateTrackPosition(0);
      if (track && skipTransition) {
        void track.offsetWidth;
        track.classList.remove("is-dragging");
      }
      for (var i = 0; i < slides.length; i++) {
        slides[i].classList.toggle("active", i === current);
      }
      for (var j = 0; j < dots.length; j++) {
        dots[j].classList.toggle("active", j === current);
        dots[j].setAttribute("aria-selected", j === current ? "true" : "false");
      }
    }

    function stopAuto() {
      if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
    }

    function startAuto() {
      stopAuto();
      if (prefersReducedMotion || pausedByLightbox || slides.length <= 1) {
        return;
      }
      timer = window.setInterval(function () {
        showSlide(current + 1);
      }, 5000);
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        showSlide(current - 1);
        startAuto();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        showSlide(current + 1);
        startAuto();
      });
    }
    for (var d = 0; d < dots.length; d++) {
      (function (idx) {
        dots[idx].addEventListener("click", function (e) {
          e.stopPropagation();
          showSlide(idx);
          startAuto();
        });
      })(d);
    }

    carousel.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        showSlide(current - 1);
        startAuto();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        showSlide(current + 1);
        startAuto();
      }
    });

    /* Touch swipe support (mobile / tablet) */
    var touchActive = false;
    var touchStartX = 0;
    var touchStartY = 0;
    var touchStartTime = 0;
    var touchLock = null;
    var touchDeltaX = 0;

    carousel.addEventListener(
      "touchstart",
      function (e) {
        if (e.touches.length !== 1) return;
        if (e.target.closest(".carousel-btn, .carousel-dot")) return;
        touchActive = true;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchStartTime = Date.now();
        touchLock = null;
        touchDeltaX = 0;
        stopAuto();
      },
      { passive: true }
    );

    carousel.addEventListener(
      "touchmove",
      function (e) {
        if (!touchActive || e.touches.length !== 1) return;
        var dx = e.touches[0].clientX - touchStartX;
        var dy = e.touches[0].clientY - touchStartY;

        if (!touchLock && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
          touchLock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        }
        if (touchLock === "x") {
          e.preventDefault();
          touchDeltaX = dx;
          var visualDx = dx;
          if ((current === 0 && dx > 0) || (current === slides.length - 1 && dx < 0)) {
            visualDx = dx * 0.45;
          }
          if (track) track.classList.add("is-dragging");
          updateTrackPosition(visualDx);
        }
      },
      { passive: false }
    );

    function finishTouch() {
      if (!touchActive) return;
      touchActive = false;
      if (track) track.classList.remove("is-dragging");

      if (touchLock === "x") {
        var elapsed = Math.max(1, Date.now() - touchStartTime);
        var velocity = Math.abs(touchDeltaX) / elapsed;
        var threshold = Math.min(56, (carousel.clientWidth || 320) * 0.16);

        if (Math.abs(touchDeltaX) > 10) {
          suppressClickUntil = Date.now() + 420;
        }
        if (Math.abs(touchDeltaX) > threshold || (Math.abs(touchDeltaX) > 20 && velocity > 0.3)) {
          showSlide(touchDeltaX < 0 ? current + 1 : current - 1);
        } else {
          showSlide(current);
        }
      }
      touchLock = null;
      touchDeltaX = 0;
      startAuto();
    }

    carousel.addEventListener("touchend", finishTouch, { passive: true });
    carousel.addEventListener("touchcancel", finishTouch, { passive: true });

    /* Mouse drag swipe support (desktop) */
    var mouseDown = false;
    var mouseDragging = false;
    var mouseStartX = 0;
    var mouseStartTime = 0;
    var mouseDeltaX = 0;

    carousel.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      if (e.target.closest(".carousel-btn, .carousel-dot")) return;
      mouseDown = true;
      mouseDragging = false;
      mouseStartX = e.clientX;
      mouseStartTime = Date.now();
      mouseDeltaX = 0;
      stopAuto();
    });

    window.addEventListener("mousemove", function (e) {
      if (!mouseDown) return;
      var dx = e.clientX - mouseStartX;
      if (!mouseDragging && Math.abs(dx) > 10) {
        mouseDragging = true;
        if (track) track.classList.add("is-dragging");
      }
      if (mouseDragging) {
        mouseDeltaX = dx;
        var visualDx = dx;
        if ((current === 0 && dx > 0) || (current === slides.length - 1 && dx < 0)) {
          visualDx = dx * 0.45;
        }
        updateTrackPosition(visualDx);
      }
    });

    window.addEventListener("mouseup", function () {
      if (!mouseDown) return;
      mouseDown = false;
      if (track) track.classList.remove("is-dragging");

      if (mouseDragging) {
        var elapsed = Math.max(1, Date.now() - mouseStartTime);
        var velocity = Math.abs(mouseDeltaX) / elapsed;
        var threshold = Math.min(72, (carousel.clientWidth || 640) * 0.14);
        suppressClickUntil = Date.now() + 420;
        if (Math.abs(mouseDeltaX) > threshold || (Math.abs(mouseDeltaX) > 24 && velocity > 0.35)) {
          showSlide(mouseDeltaX < 0 ? current + 1 : current - 1);
        } else {
          showSlide(current);
        }
      }
      mouseDragging = false;
      mouseDeltaX = 0;
      startAuto();
    });

    carousel.addEventListener("mouseenter", stopAuto);
    carousel.addEventListener("mouseleave", function () {
      if (!mouseDown) startAuto();
    });

    showSlide(0, true);
    startAuto();

    carouselsByGroup[groupName] = {
      goTo: function (idx) {
        showSlide(idx, true);
      },
      pauseForLightbox: function () {
        pausedByLightbox = true;
        stopAuto();
      },
      resumeFromLightbox: function () {
        pausedByLightbox = false;
        startAuto();
      },
      isClickSuppressed: function () {
        return Date.now() < suppressClickUntil;
      },
    };
  }

  for (var c = 0; c < carouselEls.length; c++) {
    initCarousel(carouselEls[c]);
  }

  /* 3. Interactive Publications search & year/corresponding filter */
  var searchInput = document.getElementById("pub-search");
  var yearBtns = document.querySelectorAll(".pub-year-btn");
  var corrBtn = document.getElementById("pub-corr-toggle");
  var pubItems = document.querySelectorAll(".pub-item");
  var yearGroups = document.querySelectorAll(".pub-year-group");
  var countStatus = document.getElementById("pub-count-status");

  if (pubItems.length > 0) {
    var activeYear = "all";
    var corrOnly = false;

    function applyPubFilters() {
      var q = searchInput ? searchInput.value.trim().toLowerCase() : "";
      var visibleTotal = 0;

      for (var i = 0; i < pubItems.length; i++) {
        var item = pubItems[i];
        var itemYear = item.getAttribute("data-year");
        var isCorr = item.getAttribute("data-corresponding") === "true";
        var haystack = item.getAttribute("data-search") || "";

        var matchYear = activeYear === "all" || itemYear === activeYear;
        var matchCorr = !corrOnly || isCorr;
        var matchQuery = !q || haystack.indexOf(q) !== -1;

        var show = matchYear && matchCorr && matchQuery;
        item.style.display = show ? "" : "none";
        if (show) visibleTotal++;
      }

      for (var g = 0; g < yearGroups.length; g++) {
        var group = yearGroups[g];
        var groupItems = group.querySelectorAll(".pub-item");
        var anyVisible = false;
        for (var k = 0; k < groupItems.length; k++) {
          if (groupItems[k].style.display !== "none") {
            anyVisible = true;
            break;
          }
        }
        group.style.display = anyVisible ? "" : "none";
      }

      if (countStatus) {
        if (visibleTotal === pubItems.length) {
          countStatus.textContent = "Showing all " + pubItems.length + " publications";
        } else {
          countStatus.textContent =
            "Showing " + visibleTotal + " of " + pubItems.length + " publications";
        }
      }
    }

    if (searchInput) {
      searchInput.addEventListener("input", applyPubFilters);
    }

    for (var y = 0; y < yearBtns.length; y++) {
      yearBtns[y].addEventListener("click", function () {
        activeYear = this.getAttribute("data-year") || "all";
        for (var j = 0; j < yearBtns.length; j++) {
          yearBtns[j].classList.toggle("active", yearBtns[j] === this);
        }
        applyPubFilters();
      });
    }

    if (corrBtn) {
      corrBtn.addEventListener("click", function () {
        corrOnly = !corrOnly;
        corrBtn.classList.toggle("active", corrOnly);
        corrBtn.setAttribute("aria-pressed", corrOnly ? "true" : "false");
        applyPubFilters();
      });
    }
  }

  /* 4. Universal In-Page Animated Lightbox */
  var triggers = document.querySelectorAll("[data-lightbox-group]");
  if (triggers.length > 0) {
    var groups = {};
    var lightboxEl = null;
    var backdropEl = null;
    var figureWrapEl = null;
    var imgEl = null;
    var captionEl = null;
    var counterEl = null;
    var prevNavBtn = null;
    var nextNavBtn = null;
    var closeBtn = null;

    var activeGroup = null;
    var activeIndex = 0;
    var isOpen = false;
    var closeTimer = null;
    var lastTriggerEl = null;

    function buildLightbox() {
      if (lightboxEl) return;
      lightboxEl = document.createElement("div");
      lightboxEl.id = "site-lightbox";
      lightboxEl.className = "site-lightbox";
      lightboxEl.setAttribute("role", "dialog");
      lightboxEl.setAttribute("aria-modal", "true");
      lightboxEl.setAttribute("aria-label", "Image viewer");
      lightboxEl.setAttribute("aria-hidden", "true");
      lightboxEl.hidden = true;

      lightboxEl.innerHTML =
        '<div class="lightbox-backdrop"></div>' +
        '<div class="lightbox-stage">' +
        '  <button type="button" class="lightbox-close" aria-label="Close image viewer">&times;</button>' +
        '  <button type="button" class="lightbox-nav lightbox-prev" aria-label="Previous image">&#8249;</button>' +
        '  <button type="button" class="lightbox-nav lightbox-next" aria-label="Next image">&#8250;</button>' +
        '  <div class="lightbox-figure-wrap">' +
        '    <img class="lightbox-img" src="" alt="" draggable="false">' +
        '    <div class="lightbox-caption-bar">' +
        '      <span class="lightbox-counter"></span>' +
        '      <p class="lightbox-caption"></p>' +
        "    </div>" +
        "  </div>" +
        "</div>";

      document.body.appendChild(lightboxEl);
      backdropEl = lightboxEl.querySelector(".lightbox-backdrop");
      figureWrapEl = lightboxEl.querySelector(".lightbox-figure-wrap");
      imgEl = lightboxEl.querySelector(".lightbox-img");
      captionEl = lightboxEl.querySelector(".lightbox-caption");
      counterEl = lightboxEl.querySelector(".lightbox-counter");
      prevNavBtn = lightboxEl.querySelector(".lightbox-prev");
      nextNavBtn = lightboxEl.querySelector(".lightbox-next");
      closeBtn = lightboxEl.querySelector(".lightbox-close");

      closeBtn.addEventListener("click", function () {
        closeLightbox(false);
      });
      prevNavBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        stepLightbox(-1);
      });
      nextNavBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        stepLightbox(1);
      });

      /* Touch swipe inside Lightbox (left/right switch, down to dismiss) */
      var lbTouchActive = false;
      var lbStartX = 0;
      var lbStartY = 0;
      var lbStartTime = 0;
      var lbLock = null;
      var lbDx = 0;
      var lbDy = 0;
      var lbSuppressBackdropUntil = 0;

      backdropEl.addEventListener("click", function () {
        if (Date.now() < lbSuppressBackdropUntil) return;
        closeLightbox(false);
      });

      lightboxEl.addEventListener(
        "touchstart",
        function (e) {
          if (!isOpen || e.touches.length !== 1) return;
          if (e.target.closest(".lightbox-close, .lightbox-nav")) return;
          lbTouchActive = true;
          lbStartX = e.touches[0].clientX;
          lbStartY = e.touches[0].clientY;
          lbStartTime = Date.now();
          lbLock = null;
          lbDx = 0;
          lbDy = 0;
        },
        { passive: true }
      );

      lightboxEl.addEventListener(
        "touchmove",
        function (e) {
          if (!lbTouchActive || e.touches.length !== 1) return;
          var dx = e.touches[0].clientX - lbStartX;
          var dy = e.touches[0].clientY - lbStartY;
          var items = groups[activeGroup] || [];

          if (!lbLock && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
            if (Math.abs(dx) > Math.abs(dy) && items.length > 1) {
              lbLock = "x";
            } else if (dy > 0) {
              lbLock = "y";
            }
          }

          if (lbLock === "x") {
            e.preventDefault();
            lbDx = dx;
            figureWrapEl.classList.add("is-dragging");
            figureWrapEl.style.transform = "translate3d(" + dx.toFixed(1) + "px, 0, 0)";
            figureWrapEl.style.opacity = String(clamp(1 - Math.abs(dx) / 520, 0.45, 1));
          } else if (lbLock === "y") {
            e.preventDefault();
            lbDy = Math.max(0, dy);
            var scale = clamp(1 - lbDy / 900, 0.82, 1);
            figureWrapEl.classList.add("is-dragging");
            figureWrapEl.style.transform =
              "translate3d(0, " + lbDy.toFixed(1) + "px, 0) scale(" + scale.toFixed(3) + ")";
            backdropEl.style.opacity = String(clamp(1 - lbDy / 360, 0.25, 1));
          }
        },
        { passive: false }
      );

      function finishLbTouch() {
        if (!lbTouchActive) return;
        lbTouchActive = false;
        figureWrapEl.classList.remove("is-dragging");

        var elapsed = Math.max(1, Date.now() - lbStartTime);
        if (lbLock === "x" || lbLock === "y") {
          lbSuppressBackdropUntil = Date.now() + 420;
        }
        if (lbLock === "x") {
          var vx = Math.abs(lbDx) / elapsed;
          if (Math.abs(lbDx) > 48 || (Math.abs(lbDx) > 22 && vx > 0.3)) {
            stepLightbox(lbDx < 0 ? 1 : -1);
          } else {
            figureWrapEl.style.transform = "translate3d(0, 0, 0) scale(1)";
            figureWrapEl.style.opacity = "1";
          }
        } else if (lbLock === "y") {
          var vy = lbDy / elapsed;
          if (lbDy > 75 || (lbDy > 35 && vy > 0.35)) {
            closeLightbox(true);
          } else {
            figureWrapEl.style.transform = "translate3d(0, 0, 0) scale(1)";
            backdropEl.style.opacity = "";
          }
        }
        lbLock = null;
        lbDx = 0;
        lbDy = 0;
      }

      lightboxEl.addEventListener("touchend", finishLbTouch, { passive: true });
      lightboxEl.addEventListener("touchcancel", finishLbTouch, { passive: true });
    }

    function getOriginTransform(el) {
      if (!el || prefersReducedMotion) {
        return "translate3d(0, 0, 0) scale(1)";
      }
      var target = el.tagName === "IMG" ? el : el.querySelector("img") || el;
      var rect = target.getBoundingClientRect();
      var vw = window.innerWidth || 1024;
      var vh = window.innerHeight || 768;
      var inView =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < vh &&
        rect.right > 0 &&
        rect.left < vw;
      if (!inView) {
        return "translate3d(0, 12px, 0) scale(0.92)";
      }
      var tx = clamp((rect.left + rect.width / 2 - vw / 2) * 0.44, -240, 240);
      var ty = clamp((rect.top + rect.height / 2 - vh / 2) * 0.44, -180, 180);
      return "translate3d(" + tx.toFixed(1) + "px, " + ty.toFixed(1) + "px, 0) scale(0.84)";
    }

    function renderItem(item, total, idx) {
      imgEl.src = item.src;
      imgEl.alt = item.alt || item.caption || "";
      imgEl.classList.toggle("lightbox-img--light", item.surface === "light");
      captionEl.textContent = item.caption || "";
      counterEl.textContent = total > 1 ? idx + 1 + " / " + total : "";
      prevNavBtn.hidden = total <= 1;
      nextNavBtn.hidden = total <= 1;
    }

    function pauseAllCarousels() {
      for (var key in carouselsByGroup) {
        if (Object.prototype.hasOwnProperty.call(carouselsByGroup, key)) {
          carouselsByGroup[key].pauseForLightbox();
        }
      }
    }

    function resumeAllCarousels() {
      for (var key in carouselsByGroup) {
        if (Object.prototype.hasOwnProperty.call(carouselsByGroup, key)) {
          carouselsByGroup[key].resumeFromLightbox();
        }
      }
    }

    function openLightbox(groupName, index) {
      var items = groups[groupName];
      if (!items || !items.length) return;
      buildLightbox();

      if (closeTimer) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }

      activeGroup = groupName;
      activeIndex = (index + items.length) % items.length;
      var item = items[activeIndex];
      lastTriggerEl = item.el;

      renderItem(item, items.length, activeIndex);
      backdropEl.style.opacity = "";
      lightboxEl.hidden = false;
      lightboxEl.setAttribute("aria-hidden", "false");
      document.body.classList.add("lightbox-open");
      pauseAllCarousels();

      if (prefersReducedMotion) {
        figureWrapEl.style.transform = "translate3d(0, 0, 0) scale(1)";
        figureWrapEl.style.opacity = "1";
        lightboxEl.classList.add("is-visible");
      } else {
        figureWrapEl.classList.add("is-dragging");
        figureWrapEl.style.transform = getOriginTransform(item.el);
        figureWrapEl.style.opacity = "0";
        void figureWrapEl.offsetWidth;
        figureWrapEl.classList.remove("is-dragging");

        window.requestAnimationFrame(function () {
          lightboxEl.classList.add("is-visible");
          figureWrapEl.style.transform = "translate3d(0, 0, 0) scale(1)";
          figureWrapEl.style.opacity = "1";
        });
      }

      isOpen = true;
      closeBtn.focus({ preventScroll: true });
    }

    function stepLightbox(delta) {
      if (!isOpen || !activeGroup) return;
      var items = groups[activeGroup];
      if (!items || items.length <= 1) return;

      activeIndex = (activeIndex + delta + items.length) % items.length;
      var item = items[activeIndex];
      lastTriggerEl = item.el;

      if (carouselsByGroup[activeGroup]) {
        carouselsByGroup[activeGroup].goTo(activeIndex);
      }

      if (prefersReducedMotion) {
        renderItem(item, items.length, activeIndex);
        figureWrapEl.style.transform = "translate3d(0, 0, 0) scale(1)";
        figureWrapEl.style.opacity = "1";
        return;
      }

      var enterOffset = delta > 0 ? 34 : -34;
      figureWrapEl.classList.add("is-dragging");
      figureWrapEl.style.transform = "translate3d(" + enterOffset + "px, 0, 0) scale(0.985)";
      figureWrapEl.style.opacity = "0.25";
      renderItem(item, items.length, activeIndex);
      void figureWrapEl.offsetWidth;
      figureWrapEl.classList.remove("is-dragging");

      window.requestAnimationFrame(function () {
        figureWrapEl.style.transform = "translate3d(0, 0, 0) scale(1)";
        figureWrapEl.style.opacity = "1";
      });
    }

    function closeLightbox(viaSwipeDown) {
      if (!isOpen || !lightboxEl) return;
      isOpen = false;

      var items = groups[activeGroup] || [];
      var currentItem = items[activeIndex];
      var finishClose = function () {
        lightboxEl.hidden = true;
        lightboxEl.setAttribute("aria-hidden", "true");
        backdropEl.style.opacity = "";
        figureWrapEl.style.transform = "";
        figureWrapEl.style.opacity = "";
        document.body.classList.remove("lightbox-open");
        resumeAllCarousels();
        if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
          lastTriggerEl.focus({ preventScroll: true });
        }
        closeTimer = null;
      };

      lightboxEl.classList.remove("is-visible");
      backdropEl.style.opacity = "0";

      if (prefersReducedMotion) {
        finishClose();
        return;
      }

      if (viaSwipeDown) {
        figureWrapEl.style.transform = "translate3d(0, 120px, 0) scale(0.86)";
      } else {
        figureWrapEl.style.transform = getOriginTransform(currentItem ? currentItem.el : null);
      }
      figureWrapEl.style.opacity = "0";

      closeTimer = window.setTimeout(finishClose, 240);
    }

    document.addEventListener("keydown", function (e) {
      if (!isOpen) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeLightbox(false);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepLightbox(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepLightbox(1);
      }
    });

    /* Register all lightbox triggers */
    for (var t = 0; t < triggers.length; t++) {
      (function (el) {
        var groupName = el.getAttribute("data-lightbox-group") || "default";
        var innerImg = el.tagName === "IMG" ? el : el.querySelector("img");
        var src =
          el.getAttribute("data-lightbox-src") ||
          (el.tagName === "A" ? el.getAttribute("href") : "") ||
          (innerImg ? innerImg.getAttribute("src") : "");
        if (!src) return;

        var alt = (innerImg && innerImg.getAttribute("alt")) || "";
        var caption = el.getAttribute("data-lightbox-caption") || alt;
        var surface =
          el.getAttribute("data-lightbox-surface") || (/\.png(\?|$)/i.test(src) ? "light" : "dark");

        if (!groups[groupName]) groups[groupName] = [];
        var idx = groups[groupName].length;
        groups[groupName].push({
          el: el,
          src: src,
          alt: alt,
          caption: caption,
          surface: surface,
        });

        if (el.tagName === "IMG") {
          if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
          if (!el.hasAttribute("role")) el.setAttribute("role", "button");
          if (!el.hasAttribute("aria-label")) {
            el.setAttribute("aria-label", "Enlarge image: " + (caption || "photo"));
          }
          el.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openLightbox(groupName, idx);
            }
          });
        }

        el.addEventListener("click", function (e) {
          var linkedCarousel = carouselsByGroup[groupName];
          if (linkedCarousel && linkedCarousel.isClickSuppressed()) {
            e.preventDefault();
            return;
          }
          e.preventDefault();
          openLightbox(groupName, idx);
        });
      })(triggers[t]);
    }
  }

  /* 5. News timeline scroll-reveal & external paper link handling */
  var newsLinks = document.querySelectorAll(".news-headline a[href], .timeline-text a[href]");
  for (var nl = 0; nl < newsLinks.length; nl++) {
    var href = newsLinks[nl].getAttribute("href") || "";
    if (/^https?:\/\//i.test(href)) {
      newsLinks[nl].setAttribute("target", "_blank");
      newsLinks[nl].setAttribute("rel", "noopener");
    }
  }

  var timelineWrap = document.getElementById("news-timeline");
  if (timelineWrap && !prefersReducedMotion && "IntersectionObserver" in window) {
    var tlItems = timelineWrap.querySelectorAll(".timeline-item");
    if (tlItems.length > 0) {
      timelineWrap.classList.add("timeline-reveal-ready");
      var observer = new window.IntersectionObserver(
        function (entries) {
          var batchOrder = 0;
          for (var eIdx = 0; eIdx < entries.length; eIdx++) {
            var entry = entries[eIdx];
            if (entry.isIntersecting) {
              var el = entry.target;
              var delay = Math.min(batchOrder * 45, 225);
              batchOrder++;
              el.style.transitionDelay = delay + "ms";
              el.classList.add("is-in-view");
              observer.unobserve(el);
            }
          }
        },
        { rootMargin: "0px 0px -30px 0px", threshold: 0.08 }
      );
      for (var ti = 0; ti < tlItems.length; ti++) {
        observer.observe(tlItems[ti]);
      }
    }
  }
})();
