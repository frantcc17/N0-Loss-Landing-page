// Entry point of the internal metrics panel (/reto/admin).
import './styles.css';
import { mountAdmin } from './admin.js';

const root = document.getElementById('app');
if (root) void mountAdmin(root);
