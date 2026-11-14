// Entry point of the public verification page (/reto/verificar).
import './styles.css';
import { mountVerify } from './verify.js';

const root = document.getElementById('app');
if (root) void mountVerify(root);
