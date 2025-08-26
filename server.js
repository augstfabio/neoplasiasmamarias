const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const fs = require('fs').promises;
const path = require('path');

const xss = require('xss');

const app = express();

app.use(cors({ origin: "*" })); 
app.use(helmet()); 
app.use(express.json());


const DATA_FILE = path.join(__dirname, 'data.json');


async function initializeDataFile() {
  try {
    await fs.access(DATA_FILE);
  } catch (error) {
    await fs.writeFile(DATA_FILE, JSON.stringify([], null, 2));
  }
}

const sanitizeInput = (obj) => {
  for (let key in obj) {
    if (typeof obj[key] === "string") {
      obj[key] = xss(obj[key].trim());
    } else if (typeof obj[key] === "object" && obj[key] !== null) {
      sanitizeInput(obj[key]);
    }
  }
  return obj;
};


async function loadData() {
  try {
    const data = await fs.readFile(DATA_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Erro ao carregar dados:', error);
    return [];
  }
}


async function saveData(data) {
  try {
    await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error('Erro ao salvar dados:', error);
    return false;
  }
}

app.post("/respostas", async (req, res) => {
  try {
    const cleanData = sanitizeInput(req.body);
    const respostas = await loadData();
    const novaResposta = {
      id: Date.now().toString(),
      ...cleanData
    };
    
    respostas.push(novaResposta);
    const saved = await saveData(respostas);
    
    if (saved) {
      res.status(201).json({ message: "Resposta salva com sucesso!", id: novaResposta.id });
    } else {
      res.status(500).json({ error: "Erro ao salvar resposta" });
    }
  } catch (err) {
    res.status(500).json({ error: "Erro ao salvar resposta", details: err.message });
  }
});app.get("/respostas", async (req, res) => {
  try {
    const respostas = await loadData();
    let resultado = [...respostas];

    if (req.query.limit) {
      resultado = resultado.slice(0, parseInt(req.query.limit));
    }

    if (req.query.fields) {
      const campos = req.query.fields.split(',');
      resultado = resultado.map(item => {
        const filteredItem = {};
        campos.forEach(campo => {
          if (item.hasOwnProperty(campo.trim())) {
            filteredItem[campo.trim()] = item[campo.trim()];
          }
        });
        return filteredItem;
      });
    }
    
   
    if (req.query.format === 'html') {
      let html = `
<!DOCTYPE html>
<html>
<head>
  <title>Respostas</title>
  <meta charset="UTF-8">
  <style>
    body { 
      font-family: Arial, sans-serif; 
      margin: 20px; 
    }
    
    h1 { 
      color: #333; 
    }
    
    .resposta { 
      margin-bottom: 20px; 
      padding: 15px; 
      border: 1px solid #ddd; 
      border-radius: 5px;
      background-color: #f9f9f9;
    }
    
    .campo { 
      margin-bottom: 8px; 
    }
    
    .campo-nome { 
      font-weight: bold; 
      display: inline-block;
      width: 250px;
      margin-right: 30px
    }
    
    .voltar { 
      margin-top: 30px; 
    }
  </style>
</head>
<body>
  <h1>Respostas Coletadas (${resultado.length})</h1>
`;
      
      if (resultado.length === 0) {
        html += `<p>Nenhuma resposta encontrada.</p>`;
      } else {
        resultado.forEach((resposta, index) => {
          html += `<div class="resposta">`;
          html += `<h3>Resposta ${index + 1}:</h3>`;
          
          for (const [campo, valor] of Object.entries(resposta)) {
            html += `
  <div class="campo">
    <span class="campo-nome">${campo} :</span>
    <span>${valor || '-'}</span>
  </div>
`;
          }
          
          html += `</div>`;
        });
      }
      
      html += `
  <div class="voltar">
    <a href="/">← Voltar para a página inicial</a>
  </div>
</body>
</html>
`;
      
      res.send(html);
    } else {

      res.json(resultado);
    }
  } catch (err) {
    res.status(500).json({ 
      error: "Erro ao buscar respostas", 
      details: err.message 
    });
  }
});
app.get("/estatisticas", async (req, res) => {
  try {
    const respostas = await loadData();
    
    const camposParaAnalisar = [
      'tutorSexo', 'especie', 'idade', 'raca', 'peso', 'castrada', 
      'planejaCastrar', 'gravidezPsicologica', 'beneficiosCastracao', 
      'usoContraceptivos', 'acompanhamentoVeterinario', 'conhecimentoCancerMama', 
      'apalparMamas', 'secrecaoMamas', 'alteracaoMamaria', 'historicoAnimalAlteracao',
      'resolucaoCirurgica', 'biopsia'
    ];
    
    const estatisticas = {};
    
    for (const campo of camposParaAnalisar) {
      const valores = respostas.map(r => r[campo]).filter(val => val !== undefined && val !== null && val !== '');
      
      if (valores.length > 0) {
        const contagem = {};
        valores.forEach(val => {
          contagem[val] = (contagem[val] || 0) + 1;
        });
        
        const porcentagens = {};
        for (const [valor, quantidade] of Object.entries(contagem)) {
          porcentagens[valor] = (quantidade / valores.length * 100).toFixed(2);
        }
        
        estatisticas[campo] = {
          total: valores.length,
          porcentagens: porcentagens
        };
      }
    }
    
    if (req.query.campo) {
      const campoEspecifico = req.query.campo;
      if (estatisticas[campoEspecifico]) {
        res.json({ [campoEspecifico]: estatisticas[campoEspecifico] });
      } else {
        res.status(404).json({ error: "Campo não encontrado", camposDisponiveis: Object.keys(estatisticas) });
      }
    } else if (req.query.format === 'html') {

      let html = `
        <!DOCTYPE html>
        <html>
        <head>
          <title>Estatísticas</title>
          <meta charset="UTF-8">
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; }
            h1 { color: #333; }
            .campo { 
              margin-bottom: 20px; 
              padding: 15px; 
              background: #f9f9f9; 
              border-radius: 5px;
              border: 1px solid #ddd;
            }
            .campo h2 { margin-top: 0; color: #333; }
            .item-estatistica { margin: 10px 0; }
            .voltar { margin-top: 30px; }
          </style>
        </head>
        <body>
          <h1>Estatísticas das Respostas</h1>
          <p>Total de respostas: ${respostas.length}</p>
      `;
      
      if (Object.keys(estatisticas).length === 0) {
        html += `<p>Nenhuma estatística disponível ainda.</p>`;
      } else {
        for (const [campo, dados] of Object.entries(estatisticas)) {
          html += `
            <div class="campo">
              <h2>${campo} (${dados.total} respostas)</h2>
          `;
          
          for (const [valor, porcentagem] of Object.entries(dados.porcentagens)) {
            html += `
              <div class="item-estatistica">
                <strong>${valor}:</strong> ${porcentagem}% (${Math.round(dados.total * porcentagem / 100)} respostas)
              </div>
            `;
          }
          
          html += `</div>`;
        }
      }
      
      html += `
          <div class="voltar">
            <a href="/">← Voltar para a página inicial</a>
          </div>
        </body>
        </html>
      `;
      
      res.send(html);
    } else {
      res.json(estatisticas);
    }
  } catch (err) {
    res.status(500).json({ error: "Erro ao calcular estatísticas", details: err.message });
  }
});

app.get('/', (req, res) => {
 
  res.send(`
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Sistema de Pesquisa</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          margin: 20px;
          line-height: 1.6;
        }
        h1 {
          color: #333;
          border-bottom: 2px solid #ddd;
          padding-bottom: 10px;
        }
        .endpoint {
          background: #f9f9f9;
          padding: 15px;
          margin: 15px 0;
          border-radius: 5px;
          border: 1px solid #ddd;
        }
        .btn {
          display: inline-block;
          background: #4a6fa5;
          color: white;
          padding: 10px 15px;
          text-decoration: none;
          border-radius: 4px;
          margin-top: 10px;
        }
        .btn:hover {
          background: #3a5a8a;
        }
      </style>
    </head>
    <body>
      <h1>Pesquisa neoplasias mamarias para meu bb</h1>
      <p>Desfrute do seu sistema elaborado com muita preguiça</p>
      
      <div class="endpoint">
        <h2>Visualizar Respostas</h2>
        <p>Veja todas as respostas coletadas até o momento.</p>
        <a href="/respostas?format=html" class="btn">Ver Respostas</a>
      </div>
      
      <div class="endpoint">
        <h2>Estatísticas</h2>
        <p>Analise as estatísticas e porcentagens das respostas.</p>
        <a href="/estatisticas?format=html" class="btn">Ver Estatísticas</a>
      </div>
      
     
    </body>
    </html>
  `);
});


async function startServer() {
  await initializeDataFile();
  const PORT = 5000;
  app.listen(PORT, () => console.log(`Servidor rodando...`));
}

startServer();