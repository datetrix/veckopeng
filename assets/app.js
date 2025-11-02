const STORAGE_KEY = "veckopeng";

const defaultData = () => ({
    children: [
        { id: "child1", name: "Barn 1", balance: 0 },
        { id: "child2", name: "Barn 2", balance: 0 }
    ],
    history: []
});

function createId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return `tx-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadData() {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            return defaultData();
        }
        const parsed = JSON.parse(raw);
        if (!parsed.children || !Array.isArray(parsed.children)) {
            return defaultData();
        }
        return {
            children: defaultData().children.map((child) => {
                const saved = parsed.children.find((c) => c.id === child.id);
                if (!saved) {
                    return child;
                }
                return {
                    ...child,
                    name: typeof saved.name === "string" && saved.name.trim() ? saved.name.trim() : child.name,
                    balance: Number.isFinite(Number(saved.balance)) ? Number(saved.balance) : child.balance
                };
            }),
            history: Array.isArray(parsed.history)
                ? parsed.history
                      .map((entry) => ({
                          ...entry,
                          amount: Number(entry.amount) || 0,
                          balanceAfter: Number(entry.balanceAfter) || 0,
                          timestamp: Number(entry.timestamp) || Date.now()
                      }))
                      .filter((entry) => Boolean(entry.childId))
                : []
        };
    } catch (error) {
        console.error("Kunde inte läsa sparade data", error);
        return defaultData();
    }
}

function saveData(data) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function formatCurrency(value) {
    return new Intl.NumberFormat("sv-SE", {
        style: "currency",
        currency: "SEK",
        minimumFractionDigits: value % 1 === 0 ? 0 : 2
    }).format(value);
}

function formatDate(timestamp) {
    return new Intl.DateTimeFormat("sv-SE", {
        dateStyle: "short",
        timeStyle: "short"
    }).format(new Date(timestamp));
}

class AllowanceApp {
    constructor(root) {
        this.root = root;
        this.data = loadData();
        this.childCards = Array.from(root.querySelectorAll(".child-card"));
        this.historyBody = document.querySelector("#history-body");
        this.transactionForm = document.querySelector("#transaction-form");
        this.childSelect = document.querySelector("#child-select");
        this.clearButton = document.querySelector("#clear-data");
        this.dialog = document.querySelector("#confirm-dialog");
        this.historyTemplate = document.querySelector("#history-row-template");

        this.init();
    }

    init() {
        this.populateChildSelect();
        this.populateChildNames();
        this.renderBalances();
        this.renderHistory();
        this.setupListeners();
    }

    populateChildSelect() {
        if (!this.childSelect) {
            return;
        }
        const currentValue = this.childSelect.value;
        this.data.children.forEach((child) => {
            const option = this.childSelect.querySelector(`option[value="${child.id}"]`);
            if (option) {
                option.textContent = child.name;
            }
        });
        this.childSelect.value = currentValue;
        if (!this.childSelect.value) {
            this.childSelect.value = this.data.children[0]?.id || "";
        }
    }

    populateChildNames() {
        this.childCards.forEach((card) => {
            const childId = card.dataset.childId;
            const child = this.data.children.find((item) => item.id === childId);
            const input = card.querySelector(".child-card__name");
            if (!child || !input) {
                return;
            }
            input.value = child.name;
        });
    }

    renderBalances() {
        this.childCards.forEach((card) => {
            const childId = card.dataset.childId;
            const child = this.data.children.find((item) => item.id === childId);
            const balanceEl = card.querySelector('[data-role="balance"]');
            if (!child || !balanceEl) {
                return;
            }
            balanceEl.textContent = formatCurrency(child.balance);
        });
    }

    renderHistory() {
        if (!this.historyBody || !this.historyTemplate) {
            return;
        }
        const rows = this.data.history
            .slice()
            .sort((a, b) => b.timestamp - a.timestamp)
            .map((entry) => this.createHistoryRow(entry));

        this.historyBody.innerHTML = "";
        if (rows.length === 0) {
            const emptyRow = document.createElement("tr");
            emptyRow.classList.add("history__empty");
            emptyRow.innerHTML = '<td colspan="6">Ingen historik ännu.</td>';
            this.historyBody.append(emptyRow);
            return;
        }

        rows.forEach((row) => this.historyBody.append(row));
    }

    createHistoryRow(entry) {
        const fragment = this.historyTemplate.content.cloneNode(true);
        fragment.querySelector('[data-role="date"]').textContent = formatDate(entry.timestamp);
        fragment.querySelector('[data-role="child"]').textContent = entry.childName;
        fragment.querySelector('[data-role="type"]').textContent = entry.type === "deposit" ? "Insättning" : "Utgift";
        fragment.querySelector('[data-role="amount"]').textContent = formatCurrency(entry.amount);
        fragment.querySelector('[data-role="description"]').textContent = entry.description;
        fragment.querySelector('[data-role="balance"]').textContent = formatCurrency(entry.balanceAfter);
        return fragment;
    }

    setupListeners() {
        if (this.transactionForm && this.childSelect) {
            this.transactionForm.addEventListener("submit", (event) => {
                event.preventDefault();
                const formData = new FormData(this.transactionForm);
                const childId = formData.get("child");
                const type = formData.get("type");
                const amount = Number(formData.get("amount"));
                const description = formData.get("description").trim();

                if (!childId || !type || !Number.isFinite(amount) || amount <= 0 || !description) {
                    alert("Kontrollera att du fyllt i alla fält med ett positivt belopp.");
                    return;
                }

                const child = this.data.children.find((item) => item.id === childId);
                if (!child) {
                    alert("Kunde inte hitta valt barn.");
                    return;
                }

                if (type === "expense" && child.balance - amount < 0) {
                    const confirmed = window.confirm("Det valda barnet har inte tillräckligt saldo. Vill du fortsätta?");
                    if (!confirmed) {
                        return;
                    }
                }

                const signedAmount = type === "expense" ? -amount : amount;
                child.balance = Math.round((child.balance + signedAmount) * 100) / 100;

                this.data.history.push({
                    id: createId(),
                    childId,
                    childName: child.name,
                    type,
                    amount,
                    description,
                    balanceAfter: child.balance,
                    timestamp: Date.now()
                });

                saveData(this.data);
                this.renderBalances();
                this.renderHistory();
                this.transactionForm.reset();
                this.childSelect.value = childId;
                const typeControl = this.transactionForm.elements.type;
                if (typeControl) {
                    typeControl.value = type;
                }
            });
        }

        this.childCards.forEach((card) => {
            const input = card.querySelector(".child-card__name");
            if (!input) {
                return;
            }
            ["change", "blur"].forEach((eventName) =>
                input.addEventListener(eventName, (event) => {
                    this.updateChildName(card.dataset.childId, event.target.value, input);
                })
            );
        });

        if (this.clearButton) {
            this.clearButton.addEventListener("click", () => this.handleClear());
        }
    }

    updateChildName(childId, name, input) {
        const trimmed = name.trim();
        const child = this.data.children.find((item) => item.id === childId);
        if (!child) {
            return;
        }
        if (!trimmed) {
            if (input) {
                input.value = child.name;
            }
            return;
        }
        child.name = trimmed;
        this.data.history = this.data.history.map((entry) =>
            entry.childId === childId ? { ...entry, childName: trimmed } : entry
        );
        saveData(this.data);
        this.populateChildSelect();
        this.renderHistory();
    }

    async handleClear() {
        if (typeof this.dialog?.showModal === "function") {
            const result = await new Promise((resolve) => {
                const closeHandler = (event) => {
                    this.dialog.removeEventListener("close", closeHandler);
                    resolve(this.dialog.returnValue);
                };
                this.dialog.addEventListener("close", closeHandler, { once: true });
                this.dialog.showModal();
            });

            if (result !== "confirm") {
                return;
            }
        } else if (!window.confirm("Är du säker på att du vill rensa alla sparade uppgifter?")) {
            return;
        }

        this.data = defaultData();
        saveData(this.data);
        this.populateChildSelect();
        this.populateChildNames();
        this.renderBalances();
        this.renderHistory();
        if (this.transactionForm) {
            this.transactionForm.reset();
        }
        if (this.childSelect) {
            this.childSelect.value = this.data.children[0]?.id || "";
        }
    }
}

window.addEventListener("DOMContentLoaded", () => {
    const appRoot = document.querySelector(".app");
    if (!appRoot) {
        return;
    }
    new AllowanceApp(appRoot);
});
