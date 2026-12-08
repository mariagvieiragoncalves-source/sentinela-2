const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json({ limit: "2mb" }));

const FRONTEND_DIR = path.join(__dirname, "../frontend");
app.use(express.static(FRONTEND_DIR));

// Configure DATA_DIR=/var/data no Render e monte um Persistent Disk nesse caminho.
// Sem DATA_DIR, usa backend/db.json para manter compatibilidade com o projeto atual.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "../backend");
const DB_FILE = path.join(DATA_DIR, "db.json");
const LEGACY_DB_FILE = path.join(__dirname, "../backend/db.json");

function bancoInicial() {
    return {
        usuarios: [],
        pacientes: [],
        triagens: [],
        consultas: [],
        estoque: [],
        entradasEstoque: []
    };
}

function garantirBanco() {
    fs.mkdirSync(DATA_DIR, { recursive: true });

    if (!fs.existsSync(DB_FILE)) {
        if (DB_FILE !== LEGACY_DB_FILE && fs.existsSync(LEGACY_DB_FILE)) {
            fs.copyFileSync(LEGACY_DB_FILE, DB_FILE);
        } else {
            fs.writeFileSync(DB_FILE, JSON.stringify(bancoInicial(), null, 2), "utf8");
        }
    }
}

function readDB() {
    garantirBanco();
    const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    db.usuarios ||= [];
    db.pacientes ||= [];
    db.triagens ||= [];
    db.consultas ||= [];
    db.estoque ||= [];
    db.entradasEstoque ||= [];
    return db;
}

function writeDB(db) {
    garantirBanco();
    const temporario = DB_FILE + ".tmp";
    fs.writeFileSync(temporario, JSON.stringify(db, null, 2), "utf8");
    fs.renameSync(temporario, DB_FILE);
}

function proximoId(lista) {
    return Math.max(0, ...lista.map(item => Number(item.id) || 0)) + 1;
}

function registrarHistorico(db, item) {
    db.entradasEstoque.unshift({
        id: proximoId(db.entradasEstoque),
        ...item,
        data: new Date().toISOString()
    });
}

function responderErro(res, erro, mensagem) {
    console.error(mensagem, erro);
    return res.status(500).json({ erro: mensagem });
}

// SAÚDE DO SERVIDOR
app.get("/status", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, message: "Sentinela online" });
});

// USUÁRIOS
app.post("/usuarios", (req, res) => {
    try {
        const usuario = String(req.body.usuario || "").trim();
        const senha = String(req.body.senha || "");
        const tipo = String(req.body.tipo || "").trim();

        if (!usuario || !senha || !tipo) {
            return res.status(400).json({ erro: "Preencha todos os campos." });
        }

        const tipos = ["admin", "triagem", "medico", "enfermeiro", "atendimento", "almoxarifado"];
        if (!tipos.includes(tipo)) {
            return res.status(400).json({ erro: "Setor inválido." });
        }

        const db = readDB();
        const existe = db.usuarios.some(
            item => String(item.usuario || "").toLowerCase() === usuario.toLowerCase()
        );

        if (existe) {
            return res.status(409).json({ erro: "Esse usuário já está cadastrado." });
        }

        db.usuarios.push({ usuario, senha, tipo });
        writeDB(db);
        return res.status(201).json({ mensagem: "Usuário cadastrado!" });
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível cadastrar o usuário.");
    }
});

app.get("/usuarios", (req, res) => {
    try {
        const usuarios = readDB().usuarios.map(({ usuario, tipo }) => ({ usuario, tipo }));
        res.set("Cache-Control", "no-store");
        return res.json(usuarios);
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível listar os usuários.");
    }
});

app.delete("/usuarios/:usuario", (req, res) => {
    try {
        const nome = req.params.usuario;
        const db = readDB();
        const indice = db.usuarios.findIndex(
            item => String(item.usuario || "").toLowerCase() === nome.toLowerCase()
        );

        if (indice < 0) {
            return res.status(404).json({ erro: "Usuário não encontrado." });
        }

        db.usuarios.splice(indice, 1);
        writeDB(db);
        return res.json({ mensagem: "Usuário excluído com sucesso!" });
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível excluir o usuário.");
    }
});

// LOGIN
app.post("/login", (req, res) => {
    try {
        const db = readDB();
        const nome = String(req.body.usuario || "").trim().toLowerCase();
        const senha = String(req.body.senha || "");
        const usuario = db.usuarios.find(
            item => String(item.usuario || "").toLowerCase() === nome && item.senha === senha
        );

        if (!usuario) {
            return res.status(401).json({ erro: "Login inválido" });
        }

        return res.json({ usuario: usuario.usuario, tipo: usuario.tipo });
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível realizar o login.");
    }
});

// ATENDIMENTO: CADASTRAR PACIENTE
app.post("/atendimento", (req, res) => {
    try {
        const nome = String(req.body.nome || "").trim();
        const cpf = String(req.body.cpf || "").trim();
        const tipo = String(req.body.tipo || "").trim();

        if (!nome || !cpf || !tipo) {
            return res.status(400).json({ erro: "Preencha nome, CPF e tipo de atendimento." });
        }

        const db = readDB();
        const paciente = {
            id: proximoId(db.pacientes),
            nome,
            cpf,
            tipo,
            status: "triagem",
            createdAt: new Date().toISOString()
        };

        db.pacientes.push(paciente);
        writeDB(db);
        return res.status(201).json(paciente);
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível cadastrar o paciente.");
    }
});

// ATENDIMENTO -> TRIAGEM: LISTAR PACIENTES
app.get("/pacientes", (req, res) => {
    try {
        res.set("Cache-Control", "no-store");
        return res.json(readDB().pacientes);
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível carregar os pacientes.");
    }
});

// TRIAGEM: REGISTRAR CLASSIFICAÇÃO
app.post("/triagem", (req, res) => {
    try {
        const nome = String(req.body.nome || "").trim();
        const sintoma = String(req.body.sintoma || "").trim();

        if (!nome || !sintoma) {
            return res.status(400).json({ erro: "Informe o nome do paciente e o sintoma." });
        }

        const temperaturaInformada =
            req.body.temperatura !== null &&
            req.body.temperatura !== undefined &&
            req.body.temperatura !== "";
        const temperatura = temperaturaInformada ? Number(req.body.temperatura) : null;

        if (temperaturaInformada && !Number.isFinite(temperatura)) {
            return res.status(400).json({ erro: "Temperatura inválida." });
        }

        let risco = String(req.body.risco || "verde").toLowerCase();
        if (!["verde", "amarelo", "vermelho"].includes(risco)) risco = "verde";

        if (temperatura !== null && temperatura >= 39) {
            risco = "vermelho";
        } else if (temperatura !== null && temperatura >= 38 && risco !== "vermelho") {
            risco = "amarelo";
        }

        const db = readDB();
        const pacienteId = req.body.pacienteId ? Number(req.body.pacienteId) : null;

        const triagem = {
            id: proximoId(db.triagens),
            pacienteId,
            nome,
            sintoma,
            temperatura,
            alergia: String(req.body.alergia || ""),
            observacao: String(req.body.observacao || ""),
            risco,
            status: "aguardando_medico",
            createdAt: new Date().toISOString()
        };

        db.triagens.push(triagem);

        if (pacienteId !== null) {
            const paciente = db.pacientes.find(item => Number(item.id) === pacienteId);
            if (paciente) paciente.status = "aguardando_medico";
        }

        writeDB(db);
        return res.status(201).json(triagem);
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível salvar a triagem.");
    }
});

app.get("/triagens", (req, res) => {
    try {
        res.set("Cache-Control", "no-store");
        return res.json(readDB().triagens);
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível carregar as triagens.");
    }
});

// MEDICAÇÕES DISPONÍVEIS
app.get("/lista-medicacoes", (req, res) => {
    res.json([
        "Dipirona", "Paracetamol", "Ibuprofeno", "Amoxicilina",
        "Azitromicina", "Loratadina", "Omeprazol", "Buscopan",
        "Dramin", "Soro fisiológico"
    ]);
});

// CONSULTA MÉDICA: FINALIZAR TRIAGEM
app.post("/consulta", (req, res) => {
    try {
        const triagemId = Number(req.body.triagemId);
        const nomePaciente = String(req.body.paciente || "").trim();

        if (!Number.isFinite(triagemId) || !nomePaciente) {
            return res.status(400).json({ erro: "Selecione um paciente para registrar a consulta." });
        }

        const db = readDB();
        const indice = db.triagens.findIndex(item => Number(item.id) === triagemId);

        if (indice < 0) {
            return res.status(404).json({ erro: "Triagem não encontrada ou já atendida." });
        }

        const triagem = db.triagens[indice];
        if (triagem.nome !== nomePaciente) {
            return res.status(400).json({ erro: "O paciente não corresponde à triagem selecionada." });
        }

        const consulta = {
            id: proximoId(db.consultas),
            triagemId: triagem.id,
            pacienteId: triagem.pacienteId || null,
            paciente: triagem.nome,
            diagnostico: String(req.body.diagnostico || ""),
            medicacao: String(req.body.medicacao || ""),
            obs: String(req.body.obs || ""),
            createdAt: new Date().toISOString()
        };

        db.triagens.splice(indice, 1);

        if (triagem.pacienteId) {
            const paciente = db.pacientes.find(
                item => Number(item.id) === Number(triagem.pacienteId)
            );
            if (paciente) paciente.status = "atendido";
        }

        db.consultas.push(consulta);
        writeDB(db);

        return res.status(201).json({
            mensagem: "Consulta salva e triagem removida da lista!",
            consulta
        });
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível salvar a consulta.");
    }
});

// HISTÓRICO DE CONSULTAS
app.get("/medicacoes", (req, res) => {
    try {
        res.set("Cache-Control", "no-store");
        return res.json(readDB().consultas);
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível carregar o histórico.");
    }
});

// ALMOXARIFADO: ESTOQUE
app.get("/estoque", (req, res) => {
    try {
        res.set("Cache-Control", "no-store");
        return res.json(readDB().estoque);
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível carregar o estoque.");
    }
});

app.post("/estoque", (req, res) => {
    try {
        const nome = String(req.body.nome || "").trim();
        const quantidade = Number(req.body.quantidade);
        const unidade = String(req.body.unidade || "").trim();
        const categoria = String(req.body.categoria || "").trim();

        if (!nome || !Number.isInteger(quantidade) || quantidade < 1 || !unidade || !categoria) {
            return res.status(400).json({ erro: "Preencha os campos do medicamento corretamente." });
        }

        const db = readDB();
        const duplicado = db.estoque.some(item =>
            String(item.nome).toLowerCase() === nome.toLowerCase() && item.unidade === unidade
        );

        if (duplicado) {
            return res.status(409).json({ erro: "Medicamento já cadastrado. Utilize a reposição." });
        }

        const medicamento = {
            id: proximoId(db.estoque),
            nome,
            quantidade,
            unidade,
            categoria,
            createdAt: new Date().toISOString()
        };

        db.estoque.push(medicamento);
        registrarHistorico(db, {
            medicamentoId: medicamento.id,
            nome,
            quantidade,
            unidade,
            tipo: "Cadastro inicial",
            observacao: "Primeira entrada no estoque",
            usuario: req.body.usuario || "Almoxarifado"
        });
        writeDB(db);

        return res.status(201).json({ mensagem: "Medicamento cadastrado!", medicamento });
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível cadastrar o medicamento.");
    }
});

app.post("/estoque/:id/entrada", (req, res) => {
    try {
        const id = Number(req.params.id);
        const quantidade = Number(req.body.quantidade);

        if (!Number.isInteger(quantidade) || quantidade < 1) {
            return res.status(400).json({ erro: "Quantidade inválida." });
        }

        const db = readDB();
        const medicamento = db.estoque.find(item => Number(item.id) === id);

        if (!medicamento) {
            return res.status(404).json({ erro: "Medicamento não encontrado." });
        }

        medicamento.quantidade += quantidade;
        registrarHistorico(db, {
            medicamentoId: id,
            nome: medicamento.nome,
            quantidade,
            unidade: medicamento.unidade,
            tipo: "Reposição",
            observacao: req.body.observacao || "",
            usuario: req.body.usuario || "Almoxarifado"
        });
        writeDB(db);

        return res.json({ mensagem: "Reposição realizada!", medicamento });
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível repor o estoque.");
    }
});

app.patch("/estoque/:id", (req, res) => {
    try {
        const id = Number(req.params.id);
        const db = readDB();
        const medicamento = db.estoque.find(item => Number(item.id) === id);

        if (!medicamento) {
            return res.status(404).json({ erro: "Medicamento não encontrado." });
        }

        const ajuste = Number(req.body.ajuste);
        if (!Number.isInteger(ajuste) || ajuste === 0) {
            return res.status(400).json({ erro: "Informe um ajuste inteiro diferente de zero." });
        }
        if (medicamento.quantidade + ajuste < 0) {
            return res.status(400).json({ erro: "O estoque não pode ficar negativo." });
        }

        medicamento.quantidade += ajuste;
        registrarHistorico(db, {
            medicamentoId: id,
            nome: medicamento.nome,
            quantidade: Math.abs(ajuste),
            unidade: medicamento.unidade,
            tipo: ajuste > 0 ? "Ajuste de entrada" : "Ajuste de saída",
            observacao: req.body.observacao || "Ajuste manual",
            usuario: req.body.usuario || "Almoxarifado"
        });
        writeDB(db);

        return res.json({ mensagem: "Estoque atualizado!", medicamento });
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível atualizar o estoque.");
    }
});

app.delete("/estoque/:id", (req, res) => {
    try {
        const id = Number(req.params.id);
        const db = readDB();
        const indice = db.estoque.findIndex(item => Number(item.id) === id);

        if (indice < 0) {
            return res.status(404).json({ erro: "Medicamento não encontrado." });
        }

        const removido = db.estoque.splice(indice, 1)[0];
        registrarHistorico(db, {
            medicamentoId: id,
            nome: removido.nome,
            quantidade: removido.quantidade,
            unidade: removido.unidade,
            tipo: "Exclusão de cadastro",
            observacao: "Medicamento removido",
            usuario: req.body?.usuario || "Almoxarifado"
        });
        writeDB(db);

        return res.json({ mensagem: "Medicamento removido!" });
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível remover o medicamento.");
    }
});

app.get("/estoque/historico", (req, res) => {
    try {
        res.set("Cache-Control", "no-store");
        return res.json(readDB().entradasEstoque);
    } catch (erro) {
        return responderErro(res, erro, "Não foi possível carregar o histórico do estoque.");
    }
});

// CHAMADAS DA TV (estado em memória; zera quando o serviço reinicia)
let chamadaAtual = null;
let historicoChamadas = [];

app.post("/tv/chamar", (req, res) => {
    const paciente = String(req.body.paciente || "").trim();
    if (!paciente) {
        return res.status(400).json({ erro: "Informe o nome do paciente." });
    }

    const chamada = {
        id: Date.now(),
        localTipo: req.body.localTipo || "GUICHÊ",
        localNumero: req.body.localNumero || "01",
        paciente,
        horario: new Date().toISOString()
    };

    chamadaAtual = chamada;
    historicoChamadas.unshift(chamada);
    historicoChamadas = historicoChamadas.slice(0, 10);

    return res.json({ mensagem: "Paciente chamado!", chamada, historico: historicoChamadas });
});

app.get("/tv/chamada", (req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json({ chamada: chamadaAtual, historico: historicoChamadas });
});

// ROTAS NÃO ENCONTRADAS
app.use((req, res) => {
    res.status(404).json({ erro: "Rota não encontrada: " + req.method + " " + req.path });
});

app.use((erro, req, res, next) => {
    console.error("Erro inesperado na API:", erro);
    if (res.headersSent) return next(erro);
    return res.status(500).json({ erro: "Erro interno do servidor." });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
    console.log("Sentinela iniciado na porta " + PORT);
});
