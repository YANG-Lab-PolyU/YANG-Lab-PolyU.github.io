/* Zero-dependency UI interactions for YANG Lab@PolyU */
(function () {
  "use strict";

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

  /* 2. Homepage showcase carousel */
  var carousel = document.getElementById("lab-carousel");
  if (carousel) {
    var slides = carousel.querySelectorAll(".lab-slide");
    var dots = carousel.querySelectorAll(".carousel-dot");
    var prevBtn = carousel.querySelector(".carousel-prev");
    var nextBtn = carousel.querySelector(".carousel-next");
    var current = 0;
    var timer = null;

    function showSlide(index) {
      current = (index + slides.length) % slides.length;
      for (var i = 0; i < slides.length; i++) {
        slides[i].classList.toggle("active", i === current);
      }
      for (var j = 0; j < dots.length; j++) {
        dots[j].classList.toggle("active", j === current);
      }
    }

    function startAuto() {
      stopAuto();
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }
      timer = window.setInterval(function () {
        showSlide(current + 1);
      }, 5500);
    }

    function stopAuto() {
      if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        showSlide(current - 1);
        startAuto();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        showSlide(current + 1);
        startAuto();
      });
    }
    for (var d = 0; d < dots.length; d++) {
      (function (idx) {
        dots[idx].addEventListener("click", function () {
          showSlide(idx);
          startAuto();
        });
      })(d);
    }
    carousel.addEventListener("mouseenter", stopAuto);
    carousel.addEventListener("mouseleave", startAuto);
    startAuto();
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
          countStatus.textContent = "Showing " + visibleTotal + " of " + pubItems.length + " publications";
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
})();
