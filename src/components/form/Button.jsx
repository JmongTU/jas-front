export default function Button({ label, className, onClick, auth,  }) {
    return (
        <button type="button" className={className} onClick={onClick}/>
    );
}