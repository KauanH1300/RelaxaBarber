import { Navigate, useLocation } from 'react-router-dom';

export function RedirecionarVitrine() {
  const { search } = useLocation();
  return <Navigate replace to={{ pathname: '/', search, hash: '#vitrine' }} />;
}
