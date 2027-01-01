document.addEventListener("DOMContentLoaded", () => {
    const $ = (id) => document.getElementById(id);

    // ============================================================
    // 1. DATA FOR THE PROJECT CURRENTLY ON SCREEN
    // ============================================================
    let currentAnalysis = "";
    let currentRequest = "";
    let currentProjectId = null;

    // ============================================================
    // 2. SEND A REQUEST TO FLASK AND RETURN THE JSON REPLY
    // ============================================================
    async function api(url, options = {}) {
        const response = await fetch(url, {
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            ...options
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data.error || `Request failed (${response.status})`);
        }
        return data;
    }

    // ============================================================
    // 3. SHOW A SUCCESS (GREEN) OR ERROR (RED) MESSAGE
    // ============================================================
    function showMessage(id, text, isError = false) {
        $(id).textContent = text;
        $(id).style.color = isError ? "#c43e52" : "#16865b";
    }

    // ============================================================
    // 4. THE CSS .HIDDEN CLASS USES !IMPORTANT, SO TOGGLE THE CLASS, NOT STYLE.DISPLAY
    // ============================================================
    const show = (id, visible) => $(id).classList.toggle("hidden", !visible);

    // ============================================================
    // 5. SWITCH BETWEEN THE DASHBOARD AND THE REPORT
    // ============================================================
    function showView(view) {
        show("dashboardView", view === "dashboard");
        show("resultSection", view === "result");
    }

    function showAuth() {
        show("authSection", true);
        show("appSection", false);
        showPanel("loginPanel");
    }

    function showPanel(panel) {
        show("loginPanel", panel === "loginPanel");
        show("signupPanel", panel === "signupPanel");
    }

    // ============================================================
    // 6. OPEN THE WORKSPACE AFTER SIGNING IN
    // ============================================================
    function showApp(user) {
        show("authSection", false);
        show("appSection", true);
        $("welcomeMessage").textContent = `Welcome, ${user.name}`;
        $("sidebarUser").textContent = user.email;
        $("apiStatusText").textContent = "Signed in";
        document.querySelector(".status-dot").classList.add("online");
        newProject();
        loadProjects();
    }

    // ============================================================
    // 7. ONLY WHOLE UPPERCASE LINES COUNT AS HEADINGS, SO "NEXT STEPS:" INSIDE
    // ============================================================
    // ============================================================
    // 8. THE PROJECT BRIEF IS NOT MISTAKEN FOR A NEW SECTION.
    // ============================================================
    const HEADINGS = {
        "PROJECT SUMMARY": "summary",
        "CONFIRMED REQUIREMENTS": "confirmed",
        "UNCLEAR REQUIREMENTS": "unclear",
        "MISSING REQUIREMENTS": "missing",
        "PROJECT RISKS": "risks",
        "CLIENT CLARIFICATION QUESTIONS": "questions",
        "DELIVERABLES": "deliverables",
        "RECOMMENDED NEXT STEPS": "nextSteps",
        "ORGANIZED PROJECT BRIEF": "brief",
        "EVIDENCE DETAILS": "evidence"
    };

    // ============================================================
    // 9. SPLIT THE AI REPLY INTO SECTIONS BY HEADING
    // ============================================================
    function parseAnalysis(text) {
        const sections = {};
        let current = null;

        for (const line of text.split(/\r?\n/)) {
            const heading = line.replace(/[#*]/g, "").trim().replace(/:$/, "");
            if (Object.hasOwn(HEADINGS, heading)) {
                current = HEADINGS[heading];
                sections[current] = "";
            } else if (current) {
                sections[current] += line + "\n";
            }
        }
        return sections;
    }

    // Turns the "EVIDENCE DETAILS" text into one card per requirement.
    // Returns null if the AI did not follow the format, so the plain text is shown.
    function buildEvidence(text) {
        const records = [];
        let record = null;
        let field = null;

        for (const raw of text.split("\n")) {
            const line = raw.replace(/\*\*/g, "").replace(/^[\s#•*\-\d.]+(?=Requirement|Status|Evidence|Explanation)/, "").trim();
            const match = line.match(/^(Requirement|Status|Evidence|Explanation):\s*(.*)$/);
            if (match) {
                field = match[1].toLowerCase();
                if (field === "requirement") records.push(record = {});
                if (record) record[field] = match[2];
            } else if (record && line) {
                record[field] += " " + line;   // wrapped line: keep all the text
            }
        }
        if (!records.length) return null;

        // Small helper: create an element with a class and safe text (no innerHTML)
        const make = (tag, className, content) => {
            const element = document.createElement(tag);
            element.className = className;
            if (content) element.textContent = content;
            return element;
        };

        const section = make("section", "analysis-card summary-card evidence-section");
        section.append(
            make("h3", "", "Evidence details"),
            make("p", "evidence-subtitle", "How each requirement is supported by the client's words.")
        );

        records.forEach(item => {
            const card = make("article", "evidence-item");
            const head = make("div", "evidence-head");
            const name = make("div", "");
            name.append(make("span", "evidence-label", "Requirement"), make("h4", "", item.requirement));
            const status = (item.status || "").toLowerCase().match(/confirmed|unclear|missing/)?.[0] || "";
            head.append(name, make("span", `status-badge ${status}`, item.status || "Not stated"));

            const quote = make("div", "evidence-quote");
            quote.append(make("span", "evidence-label", "Evidence"), make("blockquote", "", item.evidence));
            const why = make("div", "evidence-explanation");
            why.append(make("span", "evidence-label", "Explanation"), make("p", "", item.explanation));

            card.append(head, quote, why);
            section.appendChild(card);
        });
        return section;
    }

    function renderAnalysis(text) {
        const sections = parseAnalysis(text);
        const cards = [
            ["summary", "Project summary"],
            ["confirmed", "Confirmed requirements"],
            ["unclear", "Unclear requirements"],
            ["missing", "Missing requirements"],
            ["risks", "Project risks"],
            ["questions", "Clarification questions"],
            ["deliverables", "Deliverables"],
            ["nextSteps", "Recommended next steps"],
            ["evidence", "Evidence"]
        ];
        const grid = document.createElement("div");
        grid.className = "analysis-grid";

        const addCard = (heading, content, wide) => {
            const card = document.createElement("section");
            card.className = wide ? "analysis-card summary-card" : "analysis-card";
            const title = document.createElement("h3");
            title.textContent = heading;
            const body = document.createElement("p");
            body.style.whiteSpace = "pre-wrap";
            body.textContent = content;
            card.append(title, body);
            grid.appendChild(card);
        };

        cards.forEach(([key, heading]) => {
            const content = (sections[key] || "").trim();
            const evidence = key === "evidence" && content ? buildEvidence(content) : null;
            if (evidence) grid.appendChild(evidence);
            else if (content) addCard(heading, content, key === "summary" || key === "evidence");
        });

        // If the AI ignored the format, show the raw text instead of empty cards
        if (!grid.children.length) addCard("Analysis", text, true);

        $("analysisResult").replaceChildren(grid);
        return sections;
    }

    function showResult(title) {
        $("resultTitle").textContent = title || "Project analysis";
        show("saveProjectButton", !currentProjectId);
        show("updateProjectButton", Boolean(currentProjectId));
        showMessage("saveMessage", "");
        showView("result");
        window.scrollTo(0, 0);
    }

    // ============================================================
    // 10. CLEAR THE FORM FOR A NEW ANALYSIS
    // ============================================================
    function newProject() {
        currentAnalysis = "";
        currentRequest = "";
        currentProjectId = null;
        $("projectTitle").value = "";
        $("clientRequest").value = "";
        $("briefEditor").value = "";
        $("analysisResult").replaceChildren();
        showMessage("analysisMessage", "");
        showView("dashboard");
    }

    // ============================================================
    // 11. SHARED BY LOGIN AND SIGNUP
    // ============================================================
    async function submitAuth(url, body, messageId, form) {
        const button = form.querySelector("button");
        button.disabled = true;
        showMessage(messageId, "Please wait...");
        try {
            const data = await api(url, { method: "POST", body: JSON.stringify(body) });
            form.reset();
            showMessage(messageId, "");
            showApp(data.user);
        } catch (error) {
            showMessage(messageId, error.message, true);
        } finally {
            button.disabled = false;
        }
    }

    // ============================================================
    // 12. SEND THE CLIENT REQUEST TO THE AI
    // ============================================================
    async function analyzeProject() {
        const request = $("clientRequest").value.trim();
        if (request.length < 20) {
            showMessage("analysisMessage", "Enter at least 20 characters.", true);
            return;
        }

        const button = $("analyzeButton");
        button.disabled = true;
        button.textContent = "Analyzing...";
        showMessage("analysisMessage", "Analyzing your project. Please wait...");

        try {
            const data = await api("/analyze", {
                method: "POST",
                body: JSON.stringify({ request })
            });
            currentRequest = request;
            currentAnalysis = data.result;
            currentProjectId = null;

            const sections = renderAnalysis(currentAnalysis);
            $("briefEditor").value = (sections.brief || currentAnalysis).trim();
            showMessage("analysisMessage", "");
            showResult($("projectTitle").value.trim());
        } catch (error) {
            showMessage("analysisMessage", error.message, true);
        } finally {
            button.disabled = false;
            button.textContent = "Analyze requirements";
        }
    }

    // ============================================================
    // 13. SAVE A NEW PROJECT, OR UPDATE A SAVED ONE BELOW
    // ============================================================
    async function saveProject() {
        const button = $("saveProjectButton");
        button.disabled = true;
        try {
            const data = await api("/projects", {
                method: "POST",
                body: JSON.stringify({
                    title: $("projectTitle").value.trim() || "Untitled Project",
                    request: currentRequest,
                    analysis: currentAnalysis,
                    brief: $("briefEditor").value
                })
            });
            currentProjectId = data.project_id;
            show("saveProjectButton", false);
            show("updateProjectButton", true);
            showMessage("saveMessage", data.message);
            loadProjects();
        } catch (error) {
            showMessage("saveMessage", error.message, true);
        } finally {
            button.disabled = false;
        }
    }

    async function updateProject() {
        try {
            const data = await api(`/projects/${currentProjectId}`, {
                method: "PUT",
                body: JSON.stringify({ brief: $("briefEditor").value })
            });
            showMessage("saveMessage", data.message);
            loadProjects();
        } catch (error) {
            showMessage("saveMessage", error.message, true);
        }
    }

    // ============================================================
    // 14. REOPEN A SAVED PROJECT
    // ============================================================
    function openProject(project) {
        currentProjectId = project.id;
        currentRequest = project.client_request;
        currentAnalysis = project.analysis;
        $("projectTitle").value = project.title;
        $("clientRequest").value = currentRequest;
        const sections = renderAnalysis(currentAnalysis);
        $("briefEditor").value = project.brief ?? (sections.brief || currentAnalysis).trim();
        showResult(project.title);
    }

    async function deleteProject(id) {
        if (!confirm("Delete this project?")) return;
        try {
            await api(`/projects/${id}`, { method: "DELETE" });
            if (id === currentProjectId) newProject();
            loadProjects();
        } catch (error) {
            alert("Could not delete project: " + error.message);
        }
    }

    function makeButton(text, className, onClick) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = className;
        button.textContent = text;
        button.addEventListener("click", onClick);
        return button;
    }

    // ============================================================
    // 15. FILL THE SIDEBAR HISTORY
    // ============================================================
    async function loadProjects() {
        const container = $("projectHistory");
        try {
            const { projects } = await api("/projects");
            $("totalProjects").textContent = projects.length;
            container.replaceChildren();
            if (!projects.length) {
                container.textContent = "No saved projects yet.";
                return;
            }
            projects.forEach(project => {
                const item = document.createElement("div");
                item.className = "history-item";
                item.append(
                    makeButton(project.title, "history-open", () => openProject(project)),
                    makeButton("Delete", "history-delete", () => deleteProject(project.id))
                );
                container.appendChild(item);
            });
        } catch (error) {
            container.textContent = "Could not load project history.";
        }
    }

    // ============================================================
    // 16. COPY OR DOWNLOAD THE BRIEF
    // ============================================================
    async function copyBrief() {
        try {
            await navigator.clipboard.writeText($("briefEditor").value);
            showMessage("saveMessage", "Brief copied.");
        } catch {
            showMessage("saveMessage", "Could not copy the brief.", true);
        }
    }

    function downloadBrief() {
        const blob = new Blob([$("briefEditor").value], { type: "text/plain;charset=utf-8" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "BriefReady_Project_Brief.txt";
        link.click();
        URL.revokeObjectURL(link.href);
    }

    // ============================================================
    // 17. CONNECT BUTTONS AND FORMS TO THE FUNCTIONS ABOVE
    // ============================================================
    const on = (id, event, handler) => $(id).addEventListener(event, handler);

    on("loginForm", "submit", (event) => {
        event.preventDefault();
        submitAuth("/login", {
            email: $("loginEmail").value.trim(),
            password: $("loginPassword").value
        }, "loginMessage", event.target);
    });

    on("signupForm", "submit", (event) => {
        event.preventDefault();
        submitAuth("/signup", {
            name: $("signupName").value.trim(),
            email: $("signupEmail").value.trim(),
            password: $("signupPassword").value
        }, "signupMessage", event.target);
    });

    on("showSignup", "click", (event) => { event.preventDefault(); showPanel("signupPanel"); });
    on("showLogin", "click", (event) => { event.preventDefault(); showPanel("loginPanel"); });

    on("logoutButton", "click", async () => {
        try {
            await api("/logout", { method: "POST" });
            newProject();
            $("projectHistory").replaceChildren();
            showAuth();
        } catch (error) {
            alert("Could not sign out: " + error.message);
        }
    });

    on("newProjectButton", "click", newProject);
    on("backToDashboard", "click", newProject);
    on("dashboardNav", "click", () => showView("dashboard"));
    on("analyzeButton", "click", analyzeProject);
    on("saveProjectButton", "click", saveProject);
    on("updateProjectButton", "click", updateProject);
    on("copyBriefButton", "click", copyBrief);
    on("downloadBriefButton", "click", downloadBrief);

    // ============================================================
    // 18. ON PAGE LOAD, CHECK WHETHER THE USER IS ALREADY SIGNED IN
    // ============================================================
    api("/me")
        .then(data => data.logged_in ? showApp(data.user) : showAuth())
        .catch(showAuth);
});