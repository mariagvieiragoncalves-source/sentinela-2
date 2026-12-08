const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();

app.use(express.json());
app.use(cors());

app.use(express.static(path.join(__dirname, "../frontend")));


const DB_FILE = path.join(__dirname, "db.json");

function readDB() {
    const inicial = {
        usuarios: [],
        pacientes: [],
        triagens: [],
        consultas: []
    };

    // Criar o arquivo caso não exista
    if (!fs.existsSync(DB_FILE)) {
        fs.writeFileSync(
            DB_FILE,
            JSON.stringify(inicial, null, 2),
            "utf8"
        );

        return inicial;
    }

    // Ler o banco existente
    const db = JSON.parse(
        fs.readFileSync(DB_FILE, "utf8")
    );

    db.usuarios ||= [];
    db.pacientes ||= [];
    db.triagens ||= [];
    db.consultas ||= [];

    return db;
}

function writeDB(data) {
    fs.writeFileSync(
        DB_FILE,
        JSON.stringify(data, null, 2),
        "utf8"
    );
}


// CADASTRAR USUÁRIO
app.post("/usuarios", (req, res) => {
    const { usuario, senha, tipo } = req.body;

    if (!usuario || !senha || !tipo) {
        return res.status(400).json({
            erro: "Preencha todos os campos."
        });
    }

    const tipos = [
        "admin",
        "triagem",
        "medico",
        "enfermeiro",
        "atendimento"
    ];

    if (!tipos.includes(tipo)) {
        return res.status(400).json({
            erro: "Setor inválido."
        });
    }

    const db = readDB();

    const nome = String(usuario).trim();

    const existe = db.usuarios.some(
        u => u.usuario.toLowerCase() === nome.toLowerCase()
    );

    if (existe) {
        return res.status(409).json({
            erro: "Esse usuário já está cadastrado."
        });
    }

    db.usuarios.push({
        usuario: nome,
        senha,
        tipo
    });

    writeDB(db);

    res.status(201).json({
        mensagem: "Usuário cadastrado!"
    });
});


// LISTAR USUÁRIOS
app.get("/usuarios", (req, res) => {
    const usuarios = readDB().usuarios.map(
        ({ usuario, tipo }) => ({ usuario, tipo })
    );

    res.json(usuarios);
});


// EXCLUIR USUÁRIO
app.delete("/usuarios/:usuario", (req, res) => {
    const nome = decodeURIComponent(req.params.usuario);

    const db = readDB();

    const indice = db.usuarios.findIndex(
        u => u.usuario.toLowerCase() === nome.toLowerCase()
    );

    if (indice === -1) {
        return res.status(404).json({
            erro: "Usuário não encontrado."
        });
    }

    db.usuarios.splice(indice, 1);

    writeDB(db);

    res.json({
        mensagem: "Usuário excluído com sucesso!"
    });
});


// LOGIN
app.post("/login", (req, res) => {
const db = readDB();

const user = db.usuarios.find(u =>
u.usuario === req.body.usuario &&
u.senha === req.body.senha
);

if (!user) {
return res.status(401).json({
erro: "Login inválido"
});
}

res.json(user);
});

// ATENDIMENTO
app.post("/atendimento", (req, res) => {
const db = readDB();

const paciente = {
id: Date.now(),
nome: req.body.nome,
cpf: req.body.cpf,
tipo: req.body.tipo,
status: "triagem",
createdAt: new Date()
};

db.pacientes.push(paciente);
writeDB(db);

res.json(paciente);
});

// TRIAGEM
app.post("/triagem", (req, res) => {
const db = readDB();

let risco = req.body.risco;

if (req.body.temperatura >= 39) {
risco = "vermelho";
} else if (req.body.temperatura >= 38) {
risco = "amarelo";
} else if (!risco) {
risco = "verde";
}

const triagem = {
id: Date.now(),
nome: req.body.nome,
sintoma: req.body.sintoma,
temperatura: req.body.temperatura,
alergia: req.body.alergia,
observacao: req.body.observacao,
risco,
status: "aguardando_medico",
createdAt: new Date()
};

db.triagens.push(triagem);
writeDB(db);

res.json(triagem);
});

// LISTAR TRIAGENS
app.get("/triagens", (req, res) => {
const db = readDB();
res.json(db.triagens);
});

// IMPLEMENTADO: rota com lista fixa de medicações
app.get("/lista-medicacoes", (req, res) => {
res.json([
"Dipirona",
"Paracetamol",
"Ibuprofeno",
"Amoxicilina",
"Azitromicina",
"Loratadina",
"Omeprazol",
"Buscopan",
"Dramin",
"Soro fisiológico"
]);
});

// CONSULTA
app.post("/consulta", (req, res) => {
const db = readDB();

const consulta = {
id: Date.now(),
paciente: req.body.paciente,
diagnostico: req.body.diagnostico,
medicacao: req.body.medicacao,
obs: req.body.obs,
createdAt: new Date()
};

db.consultas.push(consulta);
writeDB(db);

res.json(consulta);
});

// MEDICAÇÕES
app.get("/medicacoes", (req, res) => {
const db = readDB();
res.json(db.consultas);
});
    
// START SERVER
const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});
