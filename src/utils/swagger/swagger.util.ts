// generar swagger.json primero
import { init as swaggerInit } from './swagger.config';
import fs from "fs";
import path from 'path';

export function saveJSON(json_file: string) {
    //create if not exist folder
    if (!fs.existsSync('./swagger')) fs.mkdirSync(`./swagger`);

    try {
        fs.writeFileSync(
            './swagger/swagger.json',
            json_file,
            'utf8'
        );
        console.log('Swagger File Generated!');
    } catch (err) {
        console.error('An error occurred while writing JSON Object to File.', err);
        throw err;
    }
    // }
}

export function getSwaggerDocument(): any {
    swaggerInit();
    // Load swagger JSON at runtime (file may be generated at startup). 
    // This avoids TS import-time error
    // when the generated ./swagger/swagger.json does not yet exist.
    const swaggerPath = path.join(
        __dirname,
        '..',
        '..',
        '..',
        'swagger',
        'swagger.json'
    );
    let swaggerDocument: any = {};
    if (fs.existsSync(swaggerPath)) {
        try {
            const raw = fs.readFileSync(swaggerPath, 'utf8');
            swaggerDocument = JSON.parse(raw);
        } catch (err) {
            // If parsing fails, leave empty and log warning
            console.warn(
                'Could not read or parse swagger.json at',
                swaggerPath,
                err
            );
        }
    } else {
        console.warn(
            'Swagger file not found at',
            swaggerPath,
            '- it will be generated at runtime and docs will be available afterwards.'
        );
    }
    return swaggerDocument;
}
